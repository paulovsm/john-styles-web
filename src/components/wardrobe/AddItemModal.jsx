import React, { useState, useEffect, useMemo, useRef } from 'react';
import Modal from '../common/Modal';
import Input from '../common/Input';
import Button from '../common/Button';
import Loading from '../common/Loading';
import { geminiService } from '../../services/api/geminiService';
import { firestoreService } from '../../services/storage/firestoreService';
import { AutoAwesome, AutoFixHigh, CameraAlt, CloudUpload, LightbulbOutlined, Undo } from '@mui/icons-material';
import {
    blobToDataUrl,
    compressImage,
    createWardrobeThumbnail,
    cropImage,
    fileFromUrl,
    flattenOnBackground,
    validateWardrobeImageFile,
} from '../../utils/imageUtils';
import ImageCropModal from '../common/ImageCropModal';
import UsageCounter from '../common/UsageCounter';
import {
    GARMENT_TYPES_BY_CATEGORY,
    TAXONOMY_VERSION,
    WARDROBE_CATEGORIES,
    deriveCategory,
    DEFAULT_STYLE_PREFERENCE,
    typesForPreference,
    GARMENT_TYPE_KEYS,
    normalizeGarmentType,
    resolveGarmentType,
} from '../../utils/garmentTaxonomy';

import { useTranslation } from 'react-i18next';
import { useUserProfileContext } from '../../contexts/UserProfileContext';

export default function AddItemModal({ isOpen, onClose, onSave, item }) {
    const { t, i18n } = useTranslation();
    // Optional on purpose: the modal must still render if it is mounted outside
    // the profile provider. Without a profile we fall back to the neutral register.
    const profile = useUserProfileContext()?.profile;

    const [file, setFile] = useState(null);
    const [thumbnailFile, setThumbnailFile] = useState(null);
    const [preview, setPreview] = useState('');
    const [photoError, setPhotoError] = useState('');
    const [processingPhoto, setProcessingPhoto] = useState(false);
    // { file, url } while the user is framing a freshly picked photo.
    const [cropSource, setCropSource] = useState(null);
    const [showAllTypes, setShowAllTypes] = useState(false);
    const [analyzing, setAnalyzing] = useState(false);
    const [analyzeError, setAnalyzeError] = useState('');
    const [cleaning, setCleaning] = useState(false);
    const [cleanupError, setCleanupError] = useState('');
    // The photo as the user framed it, kept aside the moment cleanup replaces
    // it. The model will get some garments wrong, and this photo is what the
    // try-on dresses people in — so reverting cannot depend on re-uploading.
    const [originalPhoto, setOriginalPhoto] = useState(null);
    // Set once the item's stored original no longer applies: the user reverted
    // to it (they are already looking at it) or replaced the photo with another.
    const [storedOriginalDiscarded, setStoredOriginalDiscarded] = useState(false);
    // Changes whenever the form moves on to another photo. The model takes long
    // enough for the user to open another piece, and its answer belongs to the
    // one it was asked about.
    const formVisit = useRef(0);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');

    // Offer the garment types that match the user's styling register, so a
    // menswear user isn't scrolling past dresses. Never a hard restriction:
    // "ver todos" reveals everything, and a type already saved on the item
    // stays selectable even when hidden.
    const preference = profile?.stylePreference || DEFAULT_STYLE_PREFERENCE;
    const allowedTypes = useMemo(() => {
        if (showAllTypes) return null;
        const allowed = typesForPreference(preference);
        // 'both' already covers everything — treat as unfiltered.
        return allowed.length === GARMENT_TYPE_KEYS.length ? null : new Set(allowed);
    }, [preference, showAllTypes]);
    const [formData, setFormData] = useState({
        name: '',
        description: '',
        type: '',
        color: '',
        style: '',
        brand: ''
    });

    const abandonAI = () => {
        formVisit.current += 1;
        setAnalyzing(false);
        setAnalyzeError('');
        setCleaning(false);
        setCleanupError('');
    };

    const closeCropper = () => {
        setCropSource((current) => {
            if (current) URL.revokeObjectURL(current.url);
            return null;
        });
    };

    useEffect(() => {
        if (isOpen) {
            if (item) {
                // Modal form state must be reset from the newly opened item; this is prop-to-draft synchronization.
                // eslint-disable-next-line react-hooks/set-state-in-effect
                setFormData({
                    name: item.name || '',
                    description: item.description || '',
                    type: resolveGarmentType(item) || '',
                    color: item.colors ? item.colors[0] : '',
                    style: item.styles ? item.styles[0] : '',
                    brand: item.brand || ''
                });
                setPreview(item.image || '');
                setFile(null);
                setThumbnailFile(null);
                setOriginalPhoto(null);
                setStoredOriginalDiscarded(false);
            } else {
                setFormData({
                    name: '',
                    description: '',
                    type: '',
                    color: '',
                    style: '',
                    brand: ''
                });
                setPreview('');
                setFile(null);
                setThumbnailFile(null);
                setOriginalPhoto(null);
                setStoredOriginalDiscarded(false);
            }
            setPhotoError('');
        } else {
            closeCropper();
        }
        abandonAI();
    }, [isOpen, item]);

    const handleFileChange = (e) => {
        const selectedFile = e.target.files[0];
        e.target.value = '';
        if (!selectedFile) return;
        const validationError = validateWardrobeImageFile(selectedFile);
        if (validationError) {
            setPhotoError(t(`wardrobe.errors.${validationError === 'too_large' ? 'imageTooLarge' : 'unsupportedImageType'}`));
            return;
        }

        setPhotoError('');
        // Frame first, compress second: cropping after the resize to 1500px would
        // throw away resolution in the very area the user chose to emphasise.
        setCropSource({ file: selectedFile, url: URL.createObjectURL(selectedFile) });
    };

    const handleCropConfirm = async (area) => {
        const source = cropSource;
        closeCropper();
        if (!source) return;

        // Compressing a 12MP phone photo takes 0.5–2s on the main thread; without
        // a flag the dropzone looks unchanged and the user re-taps the camera.
        setProcessingPhoto(true);
        try {
            const framed = area ? await cropImage(source.file, area) : source.file;
            const compressedFile = await compressImage(framed);
            const generatedThumbnail = await createWardrobeThumbnail(compressedFile);
            setFile(compressedFile);
            setThumbnailFile(generatedThumbnail);
            // A fresh photo invalidates any original kept from a previous
            // cleanup, and the item's stored original belongs to the photo being
            // replaced — otherwise "restore" would reach for someone else's file.
            setOriginalPhoto(null);
            setStoredOriginalDiscarded(true);
            setCleanupError('');
            const reader = new FileReader();
            reader.onloadend = () => setPreview(reader.result);
            reader.readAsDataURL(compressedFile);
        } catch (error) {
            console.error("Error compressing image:", error);
            setFile(null);
            setThumbnailFile(null);
            setPhotoError(t('wardrobe.errors.imageProcessingFailed'));
        } finally {
            setProcessingPhoto(false);
        }
    };

    // Editing an existing item hands us a stored URL and no File, so the photo
    // on screen may have to be pulled back down before the AI can see it.
    const loadPhoto = async () => file || fileFromUrl(preview);

    const handleAnalyze = async () => {
        if (!file && !preview) return;

        const visit = formVisit.current;
        setAnalyzing(true);
        setAnalyzeError('');
        try {
            const analysis = await geminiService.analyzeImage(await loadPhoto(), i18n.language);
            if (visit !== formVisit.current) return;

            const analyzedType = normalizeGarmentType(analysis.type);
            setFormData(prev => ({
                ...prev,
                name: analysis.name || prev.name,
                description: analysis.description || prev.description,
                type: analyzedType || prev.type,
                color: analysis.color || prev.color,
                style: analysis.style || prev.style,
                brand: analysis.brand || prev.brand
            }));
        } catch (error) {
            console.error("Analysis failed", error);
            if (visit !== formVisit.current) return;
            setAnalyzeError(
                error.code === 'LIMIT_REACHED'
                    ? t('wardrobe.errors.limitReached')
                    : t('wardrobe.errors.analysisFailed', 'Não foi possível preencher os dados. Tente novamente.')
            );
        } finally {
            if (visit === formVisit.current) setAnalyzing(false);
        }
    };

    const applyPhoto = async (photoFile) => {
        const thumbnail = await createWardrobeThumbnail(photoFile);
        setFile(photoFile);
        setThumbnailFile(thumbnail);
        setPreview(await blobToDataUrl(photoFile));
    };

    // Either the photo cleanup just displaced, or the one stored on a previous
    // visit. Without the stored one, reopening a cleaned item offered no way
    // back — the in-memory copy dies with the modal.
    const storedOriginalUrl = storedOriginalDiscarded ? '' : (item?.originalImageUrl || '');
    const canRestoreOriginal = Boolean(originalPhoto || storedOriginalUrl);
    const loadOriginal = async () => originalPhoto || fileFromUrl(storedOriginalUrl);

    const handleCleanUpPhoto = async () => {
        if (!file && !preview) return;

        const visit = formVisit.current;
        setCleaning(true);
        setCleanupError('');
        try {
            // Cleaning again starts over from the photo the user took: fed its
            // own output, the model drifts further from the garment every time.
            const source = await (canRestoreOriginal ? loadOriginal() : loadPhoto());
            const cleanedDataUrl = await geminiService.cleanUpPhoto(source, formData.type);
            const response = await fetch(cleanedDataUrl);
            const cleanedBlob = await response.blob();

            // Flatten before compressing: the model returns PNG and may include
            // real transparency, which JPEG would encode as black.
            const flattened = await flattenOnBackground(cleanedBlob);
            const compressed = await compressImage(flattened);
            if (visit !== formVisit.current) return;

            // An original already in Storage stays where it is: stashing it here
            // would only upload the same photo over itself on save.
            if (!storedOriginalUrl) setOriginalPhoto(source);
            await applyPhoto(compressed);
        } catch (error) {
            console.error('Photo cleanup failed', error);
            if (visit !== formVisit.current) return;
            setCleanupError(
                error.code === 'LIMIT_REACHED'
                    ? t('wardrobe.errors.limitReached')
                    : t('wardrobe.errors.cleanupFailed')
            );
        } finally {
            if (visit === formVisit.current) setCleaning(false);
        }
    };

    const handleRestoreOriginal = async () => {
        if (!canRestoreOriginal) return;
        setCleanupError('');
        try {
            await applyPhoto(await loadOriginal());
            setOriginalPhoto(null);
            setStoredOriginalDiscarded(true);
        } catch (error) {
            console.error('Restoring the original photo failed', error);
            setCleanupError(t('wardrobe.errors.restoreFailed'));
        }
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: value,
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaveError('');
        setSaving(true);

        try {
            const type = normalizeGarmentType(formData.type);
            const category = deriveCategory(type);
            if (!type || !category) {
                setSaveError(t('wardrobe.errors.typeRequired'));
                return;
            }

            const id = item?.id || Date.now().toString();
            let imageUrl = preview;
            let thumbnailUrl = item?.thumbnailUrl || '';

            // If a new image was selected (we still hold the File), upload it to
            // Storage and persist only the URL — never the base64 blob, which
            // would bloat the Firestore doc / localStorage.
            // Kept alongside the cleaned photo, not instead of it: this image is
            // what the try-on dresses people in, so a garment the cleanup got
            // wrong has to be recoverable weeks after it was catalogued.
            // Restoring makes the main photo the original again, so the item
            // should stop pointing at a separate copy of it.
            let originalImageUrl = storedOriginalDiscarded ? '' : (item?.originalImageUrl || '');

            if (file) {
                const [uploadedImage, uploadedThumbnail, uploadedOriginal] = await Promise.all([
                    firestoreService.uploadImage(file, id),
                    firestoreService.uploadThumbnail(thumbnailFile, id),
                    originalPhoto
                        ? firestoreService.uploadOriginalImage(originalPhoto, id)
                        : Promise.resolve(''),
                ]);
                imageUrl = uploadedImage;
                thumbnailUrl = uploadedThumbnail;
                // Only overwrite when this save actually produced one: destructuring
                // straight into the variable blanked the stored original on every
                // later edit that did not run cleanup again.
                if (uploadedOriginal) originalImageUrl = uploadedOriginal;
            }

            onSave({
                ...formData,
                id,
                image: imageUrl,
                ...(thumbnailUrl ? { thumbnailUrl } : {}),
                // An explicit empty value is needed when the item had one: updateItem
                // spreads over the old item, so omitting the key would keep the URL.
                ...(originalImageUrl || item?.originalImageUrl ? { originalImageUrl } : {}),
                type,
                category,
                taxonomyVersion: TAXONOMY_VERSION,
                colors: formData.color ? [formData.color] : [],
                styles: formData.style ? [formData.style] : []
            });
            onClose();
        } catch (error) {
            console.error('Error saving item:', error);
            setSaveError(t('wardrobe.errors.saveFailed', 'Falha ao salvar o item. Tente novamente.'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={item ? t('wardrobe.addModal.titleEdit') : t('wardrobe.addModal.title')}>
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label className="block text-sm font-medium text-grey-dark mb-1">{t('wardrobe.addModal.itemImage')}</label>
                    <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-grey-light border-dashed rounded-md relative hover:bg-grey-lightest transition-colors">
                        {processingPhoto ? (
                            <div className="flex flex-col items-center justify-center h-48 text-grey-medium" role="status">
                                <Loading type="spinner" size={32} className="mb-2" />
                                <p className="text-sm">{t('wardrobe.addModal.processingPhoto', 'Processando foto...')}</p>
                            </div>
                        ) : preview ? (
                            <div className="relative w-full">
                                <img src={preview} alt={t('wardrobe.addModal.previewAlt', 'Prévia da peça selecionada')} className="mx-auto h-48 object-cover rounded-md" style={{ imageOrientation: 'from-image' }} />
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setFile(null); setThumbnailFile(null); setPreview(''); setPhotoError(''); setOriginalPhoto(null); setStoredOriginalDiscarded(true); abandonAI(); }}
                                    aria-label={t('common.remove', 'Remover')}
                                    className="absolute top-0 right-0 -mt-2 -mr-2 grid place-items-center h-11 w-11 bg-white-pure rounded-full shadow-md text-grey-medium hover:text-status-error-content active:text-status-error-content z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy"
                                >
                                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </button>
                            </div>
                        ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center">
                                <div className="space-y-1 text-center">
                                    <CloudUpload className="mx-auto h-12 w-12 text-grey-medium" />
                                    <p className="text-sm text-grey-dark">{t('wardrobe.addModal.photoPrompt')}</p>
                                    <p className="text-xs text-grey-medium">{t('wardrobe.addModal.fileTypes')}</p>
                                </div>
                                <div className="mt-4 flex w-full flex-col justify-center gap-2 sm:flex-row">
                                    <label htmlFor="camera-capture" className="inline-flex cursor-pointer items-center justify-center rounded-full border border-brand-navy bg-brand-navy px-5 py-2 text-sm font-semibold text-white-pure transition-colors hover:bg-opacity-90 focus-within:ring-2 focus-within:ring-brand-navy focus-within:ring-offset-2">
                                        <CameraAlt className="mr-2" fontSize="small" />
                                        {t('wardrobe.addModal.takePhoto')}
                                        <input
                                            id="camera-capture"
                                            name="camera-capture"
                                            type="file"
                                            className="sr-only"
                                            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                                            capture="environment"
                                            onChange={handleFileChange}
                                        />
                                    </label>
                                    <label htmlFor="file-upload" className="inline-flex cursor-pointer items-center justify-center rounded-md border border-brand-navy bg-transparent px-4 py-2 text-sm font-medium text-brand-navy transition-colors hover:bg-grey-light focus-within:ring-2 focus-within:ring-brand-navy focus-within:ring-offset-2">
                                        <CloudUpload className="mr-2" fontSize="small" />
                                        {t('wardrobe.addModal.uploadImage')}
                                        <input
                                            id="file-upload"
                                            name="file-upload"
                                            type="file"
                                            className="sr-only"
                                            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                                            onChange={handleFileChange}
                                        />
                                    </label>
                                </div>
                            </div>
                        )}
                    </div>
                    {photoError && (
                        <p role="alert" className="mt-2 text-sm text-status-error-content">{photoError}</p>
                    )}
                    {!preview && (
                        <div className="mt-2 flex items-start gap-2 rounded-md bg-brand-gold/10 px-3 py-2 text-xs text-grey-dark">
                            <LightbulbOutlined className="mt-0.5 shrink-0 text-brand-gold-dark" fontSize="small" />
                            <span>{t('wardrobe.addModal.photoTip')}</span>
                        </div>
                    )}
                </div>

                {preview && (
                    <div className="flex flex-wrap justify-end gap-2">
                        {canRestoreOriginal && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleRestoreOriginal}
                                disabled={cleaning || analyzing}
                                className="text-xs"
                            >
                                <Undo className="mr-1 h-4 w-4" />
                                {t('wardrobe.addModal.restoreOriginalPhoto')}
                            </Button>
                        )}
                        {/* Keyed off the preview, not the File: editing an existing
                            item has only a stored URL, and that is exactly the
                            photo most worth cleaning. */}
                        <Button
                            type="button"
                            variant="outline"
                            onClick={handleCleanUpPhoto}
                            disabled={cleaning || analyzing}
                            className="text-xs"
                        >
                            {cleaning ? <Loading type="spinner" size={16} className="mr-2" /> : <AutoFixHigh className="mr-1 h-4 w-4" />}
                            {t(canRestoreOriginal ? 'wardrobe.addModal.cleanUpPhotoAgain' : 'wardrobe.addModal.cleanUpPhoto')}
                        </Button>
                        <Button
                            type="button"
                            variant="accent"
                            onClick={handleAnalyze}
                            disabled={analyzing || cleaning}
                            className="text-xs"
                        >
                            {analyzing ? <Loading type="spinner" size={16} className="mr-2" /> : <AutoAwesome className="mr-1 h-4 w-4" />}
                            {t('wardrobe.addModal.analyzeAI')}
                        </Button>
                    </div>
                )}

                {cleaning && (
                    <p className="text-right text-xs text-grey-medium" role="status">
                        {t('wardrobe.addModal.cleaningPhoto')}
                    </p>
                )}

                {canRestoreOriginal && !cleaning && (
                    <p className="text-right text-xs text-grey-medium">
                        {t('wardrobe.addModal.cleanedPhotoHint')}
                    </p>
                )}

                {cleanupError && (
                    <div role="alert" className="rounded-md border border-status-error bg-status-error/10 px-3 py-2 text-sm text-status-error-content">
                        {cleanupError}
                    </div>
                )}

                {preview && (
                    <UsageCounter limitType="wardrobeAnalysis" refreshKey={analyzing ? 0 : 1} className="text-right" />
                )}

                {preview && (
                    <UsageCounter limitType="backgroundRemoval" refreshKey={cleaning ? 0 : 1} className="text-right" />
                )}

                {analyzeError && (
                    <div role="alert" className="px-3 py-2 rounded-md bg-status-error/10 border border-status-error text-status-error-content text-sm">
                        {analyzeError}
                    </div>
                )}

                <Input
                    label={t('wardrobe.addModal.name')}
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder={t('wardrobe.addModal.namePlaceholder')}
                    required
                />

                <div>
                    <label htmlFor="item-description" className="block text-sm font-medium text-grey-dark mb-1">{t('wardrobe.addModal.description') || 'Description'}</label>
                    <textarea
                        id="item-description"
                        name="description"
                        value={formData.description}
                        onChange={handleChange}
                        placeholder={t('wardrobe.addModal.descriptionPlaceholder') || 'Enter a brief description'}
                        className="theme-control block w-full min-h-[80px] rounded-md border border-control-border bg-white-pure px-3 py-2 text-grey-dark shadow-sm placeholder:text-grey-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:border-brand-navy sm:text-sm"
                    />
                </div>

                <div>
                    <label htmlFor="item-type" className="block text-sm font-medium text-grey-dark mb-1">{t('wardrobe.addModal.garmentType')}</label>
                    <select
                        id="item-type"
                        name="type"
                        value={formData.type}
                        onChange={handleChange}
                        required
                        className="wardrobe-filter-select block w-full min-h-11 rounded-md border border-control-border bg-white-pure px-3 py-2 text-grey-dark shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:border-brand-navy sm:text-sm"
                    >
                        <option value="">{t('wardrobe.addModal.garmentTypePlaceholder')}</option>
                        {WARDROBE_CATEGORIES.map((category) => {
                            const types = GARMENT_TYPES_BY_CATEGORY[category]
                                .filter((type) => !allowedTypes || allowedTypes.has(type) || type === formData.type);
                            if (types.length === 0) return null;
                            return (
                                <optgroup key={category} label={t(`wardrobe.filters.categories.${category}`)}>
                                    {types.map((type) => (
                                        <option key={type} value={type}>{t(`wardrobe.types.${type}`)}</option>
                                    ))}
                                </optgroup>
                            );
                        })}
                    </select>
                    {allowedTypes && (
                        <button
                            type="button"
                            onClick={() => setShowAllTypes(true)}
                            className="mt-1 text-xs text-grey-medium underline hover:text-brand-navy"
                        >
                            {t('wardrobe.addModal.showAllTypes', 'Ver todos os tipos')}
                        </button>
                    )}
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <Input
                        label={t('wardrobe.addModal.color')}
                        name="color"
                        value={formData.color}
                        onChange={handleChange}
                        placeholder={t('wardrobe.addModal.colorPlaceholder')}
                    />
                    <Input
                        label={t('wardrobe.addModal.style')}
                        name="style"
                        value={formData.style}
                        onChange={handleChange}
                        placeholder={t('wardrobe.addModal.stylePlaceholder')}
                    />
                </div>

                <Input
                    label={t('wardrobe.addModal.brand')}
                    name="brand"
                    value={formData.brand}
                    onChange={handleChange}
                    placeholder={t('wardrobe.addModal.brandPlaceholder')}
                />

                {saveError && (
                    <div role="alert" className="px-3 py-2 rounded-md bg-status-error/10 border border-status-error text-status-error-content text-sm">
                        {saveError}
                    </div>
                )}

                <div className="flex justify-end space-x-3 pt-4 border-t border-grey-light">
                    <Button type="button" variant="text" onClick={onClose} disabled={saving}>
                        {t('wardrobe.addModal.cancel')}
                    </Button>
                    <Button type="submit" variant="primary" disabled={!formData.name || !preview || processingPhoto || saving}>
                        {saving ? <Loading type="spinner" size={16} className="mr-2" /> : null}
                        {t('wardrobe.addModal.save')}
                    </Button>
                </div>
            </form>

            <ImageCropModal
                isOpen={!!cropSource}
                imageSrc={cropSource?.url}
                onConfirm={handleCropConfirm}
                onCancel={closeCropper}
                title={t('imageCrop.wardrobeTitle')}
            />
        </Modal>
    );
}
