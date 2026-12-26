import React, { useState, useRef } from 'react';
import MainLayout from '../components/layout/MainLayout';
import Button from '../components/common/Button';
import Loading from '../components/common/Loading';
import Card from '../components/common/Card';
import UsageCounter from '../components/common/UsageCounter';
import { Link, useLocation } from 'react-router-dom';
import { useWardrobeContext } from '../contexts/WardrobeContext';
import { geminiService } from '../services/api/geminiService';
import { CloudUpload, AutoAwesome, Check, IosShare } from '@mui/icons-material';
import { shareOrDownloadImage } from '../utils/shareImage';
import { useTranslation } from 'react-i18next';
import { buildTryOnPrompt } from '../utils/tryOnPrompt';
import { firestoreService } from '../services/storage/firestoreService';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import { useToast } from '../contexts/ToastContext';
import {
    compressImage,
    cropImage,
    getWardrobeThumbnailUrl,
    toCompressedDataUrl,
    validateWardrobeImageFile,
} from '../utils/imageUtils';
import ImageCropModal from '../components/common/ImageCropModal';
import { garmentsConflict } from '../utils/garmentTaxonomy';
import { useExperience } from '../experience/ExperienceContext';
import JohnSignature from '../components/common/JohnSignature';
import { recordTryOnEvent } from '../services/storage/lookHistoryService';
import { LOOK_SOURCES, computeLookId, newJourneyId } from '../services/storage/lookHistoryModel';
import StorePieceCard from '../components/tryon/StorePieceCard';
import { readTryOnLink } from '../storefront/tryOnLink';
import { tryOnPiece } from '../storefront/tryOnPiece';
import { useStoreProduct } from '../storefront/useCatalog';

const PHOTO_ACCEPT = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';



export default function TryOnPage() {
    // `items` is the wardrobe as filtered on the wardrobe page (category, color,
    // style, search): it drives the picker grid. Anything that resolves ids —
    // a pre-selection or a saved outfit — must use `allItems`, or an active
    // filter silently drops pieces of the look.
    const { items, allItems } = useWardrobeContext();
    const location = useLocation();
    const { currentUser } = useAuth();
    const { profile, updateProfile } = useUserProfileContext();
    const toast = useToast();
    const { t } = useTranslation();
    const experience = useExperience();
    const [userPhotoPreview, setUserPhotoPreview] = useState('');
    const [savingPhoto, setSavingPhoto] = useState(false);
    // Opened from a product page of the store (`?loja=…`): the piece arrives
    // chosen, so the page only asks for the photo. No wardrobe selection, saved
    // outfits or advanced request, and `selectedItems` stays empty, which also
    // keeps the store piece out of the wardrobe's outfits and look history.
    const storeLink = readTryOnLink(location.search);
    const fromStore = Boolean(storeLink);
    const storeState = useStoreProduct(storeLink?.handle);
    const storePiece = fromStore && storeState.status === 'ready' ? tryOnPiece(storeState.data, storeLink) : null;
    const photoInputRef = useRef(null);
    const [selectedItems, setSelectedItems] = useState([]);
    // What the image is generated from.
    const pieces = fromStore ? [storePiece?.item].filter(Boolean) : selectedItems;
    const [generatedImage, setGeneratedImage] = useState('');
    const [generating, setGenerating] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [successMessage, setSuccessMessage] = useState('');
    const [retryAfter, setRetryAfter] = useState(null);
    const [advancedMode, setAdvancedMode] = useState(false);
    const [customPrompt, setCustomPrompt] = useState('');
    const [usageRefresh, setUsageRefresh] = useState(0);
    const [photoError, setPhotoError] = useState('');
    // { file, url } while the user frames a freshly picked photo.
    const [cropSource, setCropSource] = useState(null);
    const [outfits, setOutfits] = useState([]);
    const [savingOutfit, setSavingOutfit] = useState(false);
    const [sharing, setSharing] = useState(false);
    const resultRef = useRef(null);
    const advancedRef = useRef(null);
    // Invisible look history for this visit to the page (docs/look-history.md).
    // Created lazily from the navigation state and only touched in effects and
    // handlers; nothing here reaches the UI.
    const historyRef = useRef(null);
    const historySession = () => {
        if (!historyRef.current) {
            const nav = location.state?.history || {};
            historyRef.current = {
                journeyId: typeof nav.journeyId === 'string' && nav.journeyId ? nav.journeyId : newJourneyId('tryon'),
                source: LOOK_SOURCES.includes(nav.source) ? nav.source : 'manual',
                parentEventId: typeof nav.parentEventId === 'string' ? nav.parentEventId : null,
                // Ids the look started from: the REQUESTED pre-selection (or the
                // applied saved outfit), so the diff shows what the person changed.
                baseItemIds: null,
                outfitId: null,
                openedEventId: null,
                // StrictMode runs the arrival effect twice on mount (dev): the
                // arrival is one event per visit, not one per effect run.
                openedRecorded: false,
                generatedKeys: new Set(),
                lastGeneratedItems: [],
            };
        }
        return historyRef.current;
    };
    const recordLook = (type, lookItems, extra = {}) => {
        const session = historySession();
        return recordTryOnEvent(type, {
            items: lookItems,
            source: session.source,
            baseItemIds: session.baseItemIds,
            journeyId: session.journeyId,
            parentEventId: session.openedEventId || session.parentEventId,
            ...extra,
        });
    };

    const handleShare = async () => {
        if (!generatedImage) return;
        setSharing(true);
        try {
            const result = await shareOrDownloadImage(generatedImage);
            if (result === 'downloaded') toast.success(t('tryOn.downloaded', 'Imagem baixada.'));
        } catch (error) {
            console.error('Share failed', error);
            toast.error(t('tryOn.shareError', 'Não foi possível compartilhar a imagem.'));
        } finally {
            setSharing(false);
        }
    };

    // Preload the user's saved model photo so they don't re-upload each session.
    React.useEffect(() => {
        if (profile?.modelPhotoUrl && !userPhotoPreview) {
            // The profile photo arrives asynchronously and seeds the user's editable local preview once.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setUserPhotoPreview(profile.modelPhotoUrl);
        }
    }, [profile?.modelPhotoUrl]); // eslint-disable-line react-hooks/exhaustive-deps

    // Preselect items when arriving from the dashboard "outfit of the day".
    const preselectIds = location.state?.preselect;
    React.useEffect(() => {
        if (!preselectIds?.length || allItems.length === 0) return;
        const resolved = preselectIds.map((id) => allItems.find((i) => i.id === id)).filter(Boolean);
        historySession().baseItemIds = preselectIds;
        if (resolved.length) {
            // Route state intentionally initializes an editable selection after wardrobe data resolves.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setSelectedItems(resolved);
            const session = historySession();
            if (session.openedRecorded) return;
            session.openedRecorded = true;
            session.openedEventId = recordTryOnEvent('tryon_opened', {
                items: resolved,
                source: session.source,
                journeyId: session.journeyId,
                parentEventId: session.parentEventId,
            });
        }
        // Run once when we arrive with a preselection.
    }, [preselectIds]); // eslint-disable-line react-hooks/exhaustive-deps

    // Arriving from a look John suggested in the chat: seed the advanced prompt
    // with his description, so the pieces he named that are NOT in the wardrobe
    // still reach the generator. This is the copy-and-paste users were doing by
    // hand. The textarea stays editable — the seed is a starting point.
    const lookPrompt = location.state?.lookPrompt;
    React.useEffect(() => {
        if (!lookPrompt) return;
        // Route state intentionally seeds an editable prompt on arrival.
        setCustomPrompt(lookPrompt);
        setAdvancedMode(true);
        // The advanced card sits below the (long) input column on mobile, so an
        // arrival that silently prefills it looks like nothing happened.
        requestAnimationFrame(() => advancedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }, [lookPrompt]);

    const persistModelPhoto = async (blob) => {
        if (!currentUser) return;
        setSavingPhoto(true);
        try {
            const url = await firestoreService.uploadModelPhoto(blob);
            updateProfile({ modelPhotoUrl: url });
            toast.success(t('tryOn.photoSaved', 'Foto salva no seu perfil.'));
        } catch (error) {
            console.error('Error saving model photo:', error);
            // Non-fatal: the user can still generate with the local preview.
        } finally {
            setSavingPhoto(false);
        }
    };

    const handlePhotoChange = (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        // Same gate as the wardrobe upload. This input used to accept image/*,
        // which let through HEIC — decodable in Safari, not in Chrome.
        const validationError = validateWardrobeImageFile(file);
        if (validationError) {
            setPhotoError(t(`wardrobe.errors.${validationError === 'too_large' ? 'imageTooLarge' : 'unsupportedImageType'}`));
            return;
        }
        setPhotoError('');
        setCropSource({ file, url: URL.createObjectURL(file) });
    };

    const closeCropper = () => {
        setCropSource((current) => {
            if (current) URL.revokeObjectURL(current.url);
            return null;
        });
    };

    const handleCropConfirm = async (area) => {
        const source = cropSource;
        closeCropper();
        if (!source) return;

        let usable = source.file;
        try {
            const framed = area ? await cropImage(source.file, area) : source.file;
            usable = await compressImage(framed);
        } catch (error) {
            console.error('Error compressing image:', error);
        }
        const reader = new FileReader();
        reader.onloadend = () => setUserPhotoPreview(reader.result);
        reader.readAsDataURL(usable);
        // Persist as the reusable model photo (async, non-blocking).
        persistModelPhoto(usable);
    };

    const handleItemClick = (item) => {
        setSelectedItems(prevItems => {
            const isSelected = prevItems.find(i => i.id === item.id);

            if (isSelected) {
                // Deselect if already selected
                return prevItems.filter(i => i.id !== item.id);
            } else {
                // Replace anything that occupies one of the same outfit slots.
                // Composite sets may conflict with more than one broad category.
                const otherItems = prevItems.filter(i => !garmentsConflict(i, item));
                return [...otherItems, item];
            }
        });
    };

    // ── Saved outfits (reusable item combinations) ──
    React.useEffect(() => {
        if (!currentUser || fromStore) return;
        firestoreService.getOutfits(currentUser.uid).then((list) => {
            if (list) setOutfits(list);
        });
    }, [currentUser, fromStore]);

    const handleSaveOutfit = async () => {
        if (selectedItems.length === 0 || !currentUser) return;
        setSavingOutfit(true);
        try {
            const name = selectedItems.map((i) => i.name).join(' + ');
            const outfit = { name, itemIds: selectedItems.map((i) => i.id) };
            const id = await firestoreService.saveOutfit(outfit);
            setOutfits((prev) => [{ id, ...outfit }, ...prev]);
            recordLook('outfit_saved', selectedItems, { refs: { outfitId: id, galleryId: null } });
            toast.success(t('tryOn.outfitSaved', 'Look salvo.'));
        } catch (error) {
            console.error('Error saving outfit:', error);
            toast.error(t('tryOn.outfitSaveError', 'Falha ao salvar o look.'));
        } finally {
            setSavingOutfit(false);
        }
    };

    const applyOutfit = (outfit) => {
        // Select the items from this outfit that still exist in the wardrobe.
        const resolved = outfit.itemIds
            .map((id) => allItems.find((it) => it.id === id))
            .filter(Boolean);
        setSelectedItems(resolved);
        const session = historySession();
        session.source = 'saved_outfit';
        session.baseItemIds = outfit.itemIds;
        session.outfitId = outfit.id || null;
        session.openedEventId = null;
        session.parentEventId = null;
        if (resolved.length < outfit.itemIds.length) {
            toast.info(t('tryOn.outfitPartial', 'Algumas peças deste look não estão mais no guarda-roupa.'));
        }
    };

    const handleDeleteOutfit = async (outfit) => {
        try {
            await firestoreService.deleteOutfit(outfit.id, currentUser.uid);
            setOutfits((prev) => prev.filter((o) => o.id !== outfit.id));
        } catch (error) {
            console.error('Error deleting outfit:', error);
            toast.error(t('tryOn.outfitSaveError', 'Falha ao salvar o look.'));
        }
    };

    const hasAdvancedPrompt = advancedMode && customPrompt.trim().length > 0;

    const handleSaveToGallery = async () => {
        if (!generatedImage || !currentUser) return;

        setSaving(true);
        setErrorMessage('');
        setSuccessMessage('');

        try {
            // Convert generated image (URL or Base64) to Blob
            let imageBlob;
            if (generatedImage.startsWith('data:')) {
                const res = await fetch(generatedImage);
                imageBlob = await res.blob();
            } else {
                // If it's a URL, we might need to proxy it or fetch it if CORS allows
                // For now assuming it's fetchable
                const res = await fetch(generatedImage);
                imageBlob = await res.blob();
            }

            // Upload to Storage
            const storageUrl = await firestoreService.uploadGalleryImage(imageBlob);

            // Save metadata to Firestore
            const galleryId = await firestoreService.saveGalleryItem({
                imageUrl: storageUrl,
                itemsUsed: selectedItems.map(i => i.id),
                // Only the user's own words are worth keeping: a look generated
                // without a custom request has nothing to caption in the gallery.
                prompt: hasAdvancedPrompt ? customPrompt.trim() : '',
                originalPhoto: userPhotoPreview // Optional: save original photo URL if we uploaded it too
            });

            setSuccessMessage(t('tryOn.saveSuccess'));
            setSaved(true);
            // The pieces of the image being saved: the last generation, which
            // may differ from the current selection.
            recordLook('gallery_saved', historySession().lastGeneratedItems, {
                refs: { outfitId: null, galleryId: typeof galleryId === 'string' ? galleryId : null },
            });

            // Clear success message after 3 seconds
            setTimeout(() => {
                setSuccessMessage('');
                setSaved(false);
            }, 3000);

        } catch (error) {
            console.error('Error saving to gallery:', error);
            setErrorMessage(t('tryOn.errors.saveFailed') || 'Failed to save to gallery');
        } finally {
            setSaving(false);
        }
    };

    // Advanced mode can stand on its own: a described look needs no wardrobe
    // piece, and the API already accepts zero item images — only the prompt is
    // required server-side.
    const hasLookSource = pieces.length > 0 || hasAdvancedPrompt;
    const canGenerate = !!userPhotoPreview && hasLookSource;

    // The result panel used to ask for a photo and an item no matter what was
    // already done, so it kept requesting things the user had just provided.
    const emptyStateKey = fromStore
        ? 'tryOn.store.placeholder'
        : canGenerate
            ? 'tryOn.placeholderReady'
            : !userPhotoPreview && !hasLookSource
                ? 'tryOn.placeholderNeedsBoth'
                : userPhotoPreview
                    ? 'tryOn.placeholderNeedsItem'
                    : 'tryOn.placeholderNeedsPhoto';

    const handleGenerate = async () => {
        if (!canGenerate) return;

        setGenerating(true);
        setErrorMessage('');
        setRetryAfter(null);
        const lookItems = selectedItems;
        let outcome = 'failed';

        // On mobile the result panel stacks BELOW the (long) input column, so a
        // tap on Generate looks like nothing happened. Bring the result — with
        // its loading state — into view.
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        }

        try {
            const prompt = buildTryOnPrompt({
                items: pieces,
                customRequest: hasAdvancedPrompt ? customPrompt : '',
            });

            // Convert to inline base64 for the API, RE-COMPRESSED so the combined
            // payload (photo + items) stays under the serverless body limit.
            const itemImages = await Promise.all(
                pieces.map(item => toCompressedDataUrl(item.image))
            );
            const userImageData = await toCompressedDataUrl(userPhotoPreview);
            const imageUrl = await geminiService.generateImage(prompt, userImageData, itemImages);
            setGeneratedImage(imageUrl);
            setUsageRefresh((n) => n + 1); // refresh the remaining-usage counter
            outcome = 'ok';
            historySession().lastGeneratedItems = lookItems;
        } catch (error) {
            console.error("Try-on generation failed", error);

            // Daily per-user limit reached (enforced server-side).
            if (error.code === 'LIMIT_REACHED') {
                outcome = 'limit';
                setErrorMessage(t('tryOn.errors.limitReached'));
            }
            // Upstream Gemini quota (temporary, retry after a delay).
            else if (error.code === 'QUOTA_EXCEEDED') {
                const waitTime = error.retryAfter || 60;
                setRetryAfter(waitTime);
                setErrorMessage(t('tryOn.errors.quotaExceeded', { seconds: waitTime }));

                // Auto-clear error after wait time
                setTimeout(() => {
                    setErrorMessage('');
                    setRetryAfter(null);
                }, waitTime * 1000);
            }
            // Network-level failure (fetch rejected) — clearer than "Failed to fetch".
            else if (error.name === 'TypeError' || /failed to fetch/i.test(error.message || '')) {
                setErrorMessage(t('tryOn.errors.network', 'Falha de conexão ao gerar o look. Verifique sua internet e tente novamente.'));
            }
            // Generic error
            else {
                setErrorMessage(error.message || t('tryOn.errors.genericError'));
            }
        } finally {
            setGenerating(false);
            // One tryon_generated per distinct composition and outcome in this
            // visit: a retry of the same look is not a new choice.
            const lookId = computeLookId(lookItems.map((item) => item.id));
            const session = historySession();
            const key = `${lookId}:${outcome}`;
            if (lookId && !session.generatedKeys.has(key)) {
                session.generatedKeys.add(key);
                recordLook('tryon_generated', lookItems, {
                    outcome,
                    refs: session.outfitId ? { outfitId: session.outfitId, galleryId: null } : null,
                });
            }
        }
    };

    return (
        <MainLayout>
            {experience.isUniversal ? (
                <div className="mb-6 border-l-[3px] border-brand-gold pl-4">
                    <JohnSignature compact className="mb-4" />
                    <h1 className="text-xl font-serif font-bold text-brand-navy sm:text-2xl">
                        {t(fromStore ? 'tryOn.store.title' : 'experienceV2.tryOn.title')}
                    </h1>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-grey-medium">
                        {t(fromStore ? 'tryOn.store.description' : 'experienceV2.tryOn.description')}
                    </p>
                </div>
            ) : (
                <h1 className="text-xl sm:text-2xl font-serif font-bold text-brand-navy mb-6">{t(fromStore ? 'tryOn.store.title' : 'tryOn.title')}</h1>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Left Column: Inputs */}
                <div className="space-y-6">
                    {fromStore && <StorePieceCard state={storeState} piece={storePiece} />}

                    {/* Step 1: Upload User Photo */}
                    <Card>
                        <Card.Body>
                            <Card.Title as="h2" className="mb-4">{t(fromStore ? 'tryOn.store.photo' : 'tryOn.uploadPhoto')}</Card.Title>
                            <div className="flex justify-center px-6 pt-5 pb-6 border-2 border-grey-light border-dashed rounded-md relative">
                                {userPhotoPreview ? (
                                    <div className="relative">
                                        <img src={userPhotoPreview} alt={t('tryOn.uploadPhoto')} className="mx-auto h-64 object-cover rounded-md" />
                                        {savingPhoto && (
                                            <span className="absolute bottom-1 left-1 text-[10px] bg-brand-navy/80 text-white-pure px-2 py-0.5 rounded-full">
                                                {t('common.saving', 'Salvando...')}
                                            </span>
                                        )}
                                        {/* From the store the photo is swapped below, never deleted from the profile. */}
                                        {!fromStore && (
                                            <button
                                                onClick={() => { setUserPhotoPreview(''); updateProfile({ modelPhotoUrl: null }); }}
                                                aria-label={t('common.remove', 'Remover')}
                                                className="absolute top-0 right-0 -mt-2 -mr-2 grid h-11 w-11 place-items-center bg-white-pure rounded-full shadow-md text-grey-medium hover:text-status-error-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy"
                                            >
                                                <span className="sr-only">{t('common.remove', 'Remover')}</span>
                                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                                </svg>
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <label htmlFor="user-photo-upload" className="w-full h-full flex flex-col items-center justify-center cursor-pointer">
                                        <div className="space-y-1 text-center">
                                            <CloudUpload className="mx-auto h-12 w-12 text-grey-medium" />
                                            <div className="flex text-sm text-grey-medium justify-center">
                                                <span className="relative bg-white-pure rounded-md font-medium text-brand-navy hover:text-brand-navy focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-brand-navy">
                                                    <span>{t('wardrobe.addModal.uploadImage')}</span>
                                                    <input ref={photoInputRef} id="user-photo-upload" name="user-photo-upload" type="file" className="sr-only" accept={PHOTO_ACCEPT} onChange={handlePhotoChange} />
                                                </span>
                                            </div>
                                            <p className="text-xs text-grey-medium">{t('tryOn.uploadPhotoDescription')}</p>
                                        </div>
                                    </label>
                                )}
                            </div>
                            {fromStore && userPhotoPreview && (
                                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                                    <p className="min-w-0 flex-1 basis-48 text-sm text-grey-medium">{t('tryOn.store.photoHint')}</p>
                                    <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border border-brand-navy px-5 py-2 text-sm font-semibold text-brand-navy hover:bg-grey-light focus-within:ring-2 focus-within:ring-brand-navy focus-within:ring-offset-2">
                                        {t('tryOn.store.changePhoto')}
                                        <input type="file" className="sr-only" accept={PHOTO_ACCEPT} onChange={handlePhotoChange} />
                                    </label>
                                </div>
                            )}
                            {photoError && (
                                <p role="alert" className="mt-2 text-sm text-status-error-content">{photoError}</p>
                            )}
                        </Card.Body>
                    </Card>

                    {!fromStore && (
                        <>
                            {/* Step 2: Select Items */}
                            <Card>
                                <Card.Body>
                                    <Card.Title as="h2" className="mb-4">{t('tryOn.selectItem')}</Card.Title>
                                    {items.length === 0 ? (
                                        <p className="text-sm text-grey-medium">{t('tryOn.noItemsWardrobe')}</p>
                                    ) : (
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 max-h-64 overflow-y-auto">
                                            {items.map((item) => {
                                                const isSelected = selectedItems.some(i => i.id === item.id);
                                                return (
                                                    <button
                                                        key={item.id}
                                                        type="button"
                                                        aria-pressed={isSelected}
                                                        onClick={() => handleItemClick(item)}
                                                        className={`block w-full text-left cursor-pointer border-2 rounded-md overflow-hidden relative ${isSelected ? 'border-brand-navy ring-2 ring-brand-navy ring-opacity-50' : 'border-transparent'
                                                            }`}
                                                    >
                                                        <img src={getWardrobeThumbnailUrl(item)} alt={item.name} loading="lazy" className="w-full h-24 object-cover" />
                                                        <p className="break-words p-1 text-center text-xs lg:truncate">{item.name}</p>
                                                        {isSelected && (
                                                            <div className="absolute top-1 right-1 bg-brand-navy text-white-pure rounded-full p-0.5">
                                                                <Check style={{ fontSize: 12 }} />
                                                            </div>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                    {selectedItems.length > 0 && (
                                        <div className="mt-4 pt-4 border-t border-grey-light">
                                            <div className="flex items-center justify-between mb-2">
                                                <p className="text-sm font-medium text-brand-navy">{t('tryOn.selectedItems', 'Peças selecionadas:')}</p>
                                                <Button variant="text" className="text-xs py-1" onClick={handleSaveOutfit} disabled={savingOutfit}>
                                                    {savingOutfit ? <Loading type="spinner" size={14} className="mr-1" /> : null}
                                                    {t('tryOn.saveOutfit', 'Salvar look')}
                                                </Button>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                {/* A pre-selection or saved outfit can bring in pieces the
                                                    filtered grid above does not show, so each chip carries its
                                                    own remove button — the grid can't deselect what it hides. */}
                                                {selectedItems.map(item => (
                                                    <span key={item.id} className="inline-flex items-center rounded-full text-xs font-medium bg-brand-navy/10 text-brand-navy">
                                                        <span className="py-0.5 pl-2.5">{item.category}: {item.name}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setSelectedItems((prev) => prev.filter((i) => i.id !== item.id))}
                                                            aria-label={`${t('common.remove', 'Remover')} ${item.name}`}
                                                            className="grid place-items-center h-11 w-11 shrink-0 rounded-full hover:text-status-error-content active:text-status-error-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy"
                                                        >
                                                            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {outfits.length > 0 && (
                                        <div className="mt-4 pt-4 border-t border-grey-light">
                                            <p className="text-sm font-medium text-brand-navy mb-2">{t('tryOn.myOutfits', 'Meus looks')}</p>
                                            <div className="flex flex-wrap gap-2">
                                                {outfits.map((outfit) => (
                                                    <span key={outfit.id} className="inline-flex items-center rounded-full text-xs font-medium bg-brand-gold/15 text-brand-gold-dark">
                                                        <button type="button" onClick={() => applyOutfit(outfit)} className="min-h-11 max-w-[160px] break-words rounded-md py-1.5 pl-3 pr-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy lg:truncate" title={outfit.name}>
                                                            {outfit.name}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteOutfit(outfit)}
                                                            aria-label={t('common.delete', 'Excluir')}
                                                            className="grid place-items-center h-11 w-11 shrink-0 hover:text-status-error-content active:text-status-error-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy"
                                                        >
                                                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </Card.Body>
                            </Card>

                            {/* Step 3: Advanced Mode */}
                            <div ref={advancedRef} className="scroll-mt-4">
                            <Card>
                                <Card.Body>
                                    <div className="flex items-center justify-between mb-4">
                                        <Card.Title as="h2" className="mb-0">{t('tryOn.advancedMode')}</Card.Title>
                                        <label className="relative inline-flex items-center cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={advancedMode}
                                                onChange={(e) => setAdvancedMode(e.target.checked)}
                                                className="sr-only peer"
                                            />
                                            <div className="w-11 h-6 bg-grey-light peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-brand-navy/20 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white-pure after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white-pure after:border-grey-light after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-navy"></div>
                                        </label>
                                    </div>
                                    {advancedMode && (
                                        <div className="space-y-2">
                                            <label className="block text-sm font-medium text-grey-dark">
                                                {t('tryOn.customPrompt')}
                                            </label>
                                            <textarea
                                                value={customPrompt}
                                                onChange={(e) => setCustomPrompt(e.target.value)}
                                                placeholder={t('tryOn.customPromptPlaceholder')}
                                                className="theme-control w-full px-3 py-2 border border-control-border rounded-md shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:border-brand-navy sm:text-sm min-h-[100px]"
                                            />
                                            <p className="text-xs text-grey-medium">
                                                {t('tryOn.customPromptHelp')}
                                            </p>
                                            {selectedItems.length === 0 && (
                                                <p className="text-xs text-grey-medium">
                                                    {t('tryOn.advancedWithoutItems')}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                </Card.Body>
                            </Card>
                            </div>
                        </>
                    )}

                    {/* Error/Success Message Display */}
                    {(errorMessage || successMessage) && (
                        <div className={`px-4 py-3 rounded-md mb-4 ${errorMessage
                            ? 'bg-status-error/10 border border-status-error text-status-error-content'
                            : 'bg-status-success/10 border border-status-success text-status-success-content'
                            }`}>
                            <p className="text-sm font-medium">{errorMessage || successMessage}</p>
                            {retryAfter && (
                                <p className="text-xs mt-1">
                                    {t('tryOn.errors.retryIn', { seconds: retryAfter })}
                                </p>
                            )}
                        </div>
                    )}

                    {fromStore && !userPhotoPreview ? (
                        // The photo is the only thing left to do, so the main button does it.
                        <Button variant="primary" className="w-full py-3" onClick={() => photoInputRef.current?.click()}>
                            {t('tryOn.store.choosePhoto')}
                        </Button>
                    ) : (
                        <Button
                            variant="primary"
                            className="w-full py-3"
                            disabled={!canGenerate || generating || !!retryAfter}
                            onClick={handleGenerate}
                        >
                            {generating ? <Loading type="spinner" size={20} className="mr-2" /> : <AutoAwesome className="mr-2" />}
                            {t(fromStore ? 'tryOn.store.generate' : 'tryOn.generate')}
                        </Button>
                    )}
                    {fromStore && <p className="text-center text-sm text-grey-medium">{t('tryOn.store.note')}</p>}
                    <UsageCounter limitType="lookGeneration" refreshKey={usageRefresh} className="text-center" />
                </div>

                {/* Right Column: Result — the hero moment */}
                <div ref={resultRef} className="lg:sticky lg:top-6 h-fit scroll-mt-4">
                    {generating ? (
                        <div className="rounded-2xl border border-grey-light bg-white-off flex items-center justify-center min-h-[280px] sm:min-h-[500px]">
                            <div className="text-center px-6">
                                <Loading type="spinner" size={48} className="mb-4" />
                                <p className="text-brand-navy font-medium">{t('tryOn.generating')}</p>
                                <p className="text-sm text-grey-medium mt-2">{t('tryOn.generatingDescription')}</p>
                            </div>
                        </div>
                    ) : generatedImage ? (
                        <div className="animate-reveal">
                            <div className="relative overflow-hidden rounded-2xl bg-black shadow-2xl">
                                <img
                                    src={generatedImage}
                                    alt={t('tryOn.yourLook')}
                                    className="w-full max-h-[72vh] object-contain"
                                />
                                <div className="absolute top-3 left-3 inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-black/50 text-[#fff] backdrop-blur-sm">
                                    <AutoAwesome style={{ fontSize: 14 }} />
                                    {t('tryOn.yourLook')}
                                </div>
                            </div>
                            <div className="mt-4 flex flex-wrap justify-center gap-3">
                                {storePiece && (
                                    <Link
                                        to={storePiece.path}
                                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-brand-navy px-5 py-3 text-sm font-semibold text-white-pure hover:bg-opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:ring-offset-2"
                                    >
                                        {t('tryOn.store.buy')}
                                    </Link>
                                )}
                                <Button variant="outline" onClick={() => setGeneratedImage('')}>
                                    {t('tryOn.tryAnother')}
                                </Button>
                                <Button variant="outline" onClick={handleShare} disabled={sharing}>
                                    {sharing ? <Loading type="spinner" size={18} className="mr-2" /> : <IosShare className="mr-2 h-5 w-5" />}
                                    {t('tryOn.share', 'Compartilhar')}
                                </Button>
                                <Button
                                    variant={fromStore ? 'outline' : 'primary'}
                                    onClick={handleSaveToGallery}
                                    disabled={saving || saved}
                                    className={saved ? "bg-status-success border-status-success hover:bg-status-success" : ""}
                                >
                                    {saving ? <Loading type="spinner" size={20} className="mr-2" /> : saved ? <Check className="mr-2" /> : <CloudUpload className="mr-2" />}
                                    {saved ? t('common.saved', 'Salvo!') : t('tryOn.saveGallery')}
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <div className="rounded-2xl border border-dashed border-grey-light bg-white-off flex items-center justify-center min-h-[240px] sm:min-h-[500px]">
                            {/* Say what the panel is for first: on desktop it is half the
                                screen, and an instruction on its own never explained why. */}
                            <div className="px-6 text-center">
                                <AutoAwesome className="mx-auto mb-4 h-16 w-16 text-grey-medium opacity-20" />
                                <p className="font-medium text-brand-navy">{t('tryOn.placeholderTitle')}</p>
                                <p className="mt-1 text-sm text-grey-medium">{t(emptyStateKey)}</p>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <ImageCropModal
                isOpen={!!cropSource}
                imageSrc={cropSource?.url}
                onConfirm={handleCropConfirm}
                onCancel={closeCropper}
                title={t('imageCrop.modelTitle')}
            />
        </MainLayout>
    );
}
