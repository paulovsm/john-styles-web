import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import AddItemModal from './AddItemModal';

const storageMocks = vi.hoisted(() => ({
    uploadImage: vi.fn(),
    uploadThumbnail: vi.fn(),
    uploadOriginalImage: vi.fn(),
}));
const geminiMocks = vi.hoisted(() => ({ analyzeImage: vi.fn(), cleanUpPhoto: vi.fn() }));
const imageMocks = vi.hoisted(() => ({
    compressImage: vi.fn((file) => Promise.resolve(file)),
    createWardrobeThumbnail: vi.fn(() => Promise.resolve(new File(['thumb'], 'thumb.webp', { type: 'image/webp' }))),
    cropImage: vi.fn((file) => Promise.resolve(file)),
    fileFromUrl: vi.fn(),
    flattenOnBackground: vi.fn(),
}));
// The area react-easy-crop would report for the user's framing.
const CROP_AREA = vi.hoisted(() => ({ x: 12, y: 34, width: 200, height: 400 }));

// The real cropper measures its container, which jsdom has no layout for. The
// stub stands in for the gesture and reports an area, which is what we assert on.
vi.mock('react-easy-crop', async () => {
    const { useEffect } = await import('react');
    return {
        default: function CropperStub({ onCropComplete }) {
            useEffect(() => { onCropComplete({}, CROP_AREA); }, [onCropComplete]);
            return null;
        },
    };
});

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key) => ({
            'wardrobe.addModal.title': 'Adicionar item',
            'wardrobe.addModal.itemImage': 'Imagem do item',
            'wardrobe.addModal.takePhoto': 'Tirar foto',
            'wardrobe.addModal.uploadImage': 'Enviar arquivo',
        }[key] || key),
        i18n: { language: 'pt' },
    }),
}));
// Stubbed for its import graph, not its value: the real module reaches
// firebaseConfig, which calls getAuth() at import time and throws without
// Firebase env vars (CI has none).
vi.mock('../../contexts/UserProfileContext', () => ({ useUserProfileContext: () => ({ profile: {} }) }));
vi.mock('../../services/api/geminiService', () => ({ geminiService: geminiMocks }));
vi.mock('../../services/storage/firestoreService', () => ({ firestoreService: storageMocks }));
vi.mock('../../utils/imageUtils', async (importOriginal) => ({
    ...(await importOriginal()),
    ...imageMocks,
}));
vi.mock('../common/UsageCounter', () => ({ default: () => null }));

// jsdom implements neither, and the crop step needs a URL for the picked file.
beforeAll(() => {
    URL.createObjectURL = vi.fn(() => 'blob:photo');
    URL.revokeObjectURL = vi.fn();
});

/** Picks a file and clears the crop step the way the user would. */
async function pickPhoto(user, file, { crop = false } = {}) {
    await user.upload(screen.getByLabelText('Enviar arquivo'), file);
    await user.click(await screen.findByRole('button', {
        name: crop ? 'imageCrop.confirm' : 'imageCrop.useWholePhoto',
    }));
}

describe('AddItemModal photo sources', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        imageMocks.compressImage.mockImplementation((file) => Promise.resolve(file));
        imageMocks.createWardrobeThumbnail.mockResolvedValue(new File(['thumb'], 'thumb.webp', { type: 'image/webp' }));
        imageMocks.cropImage.mockImplementation((file) => Promise.resolve(file));
    });

    it('offers camera capture and file upload separately', () => {
        render(<AddItemModal isOpen onClose={() => {}} onSave={() => {}} />);

        const cameraInput = screen.getByLabelText('Tirar foto');
        const uploadInput = screen.getByLabelText('Enviar arquivo');
        expect(cameraInput).toHaveAttribute('type', 'file');
        expect(cameraInput).toHaveAttribute('capture', 'environment');
        expect(cameraInput.getAttribute('accept')).toContain('image/webp');
        expect(uploadInput).toHaveAttribute('type', 'file');
        expect(uploadInput).not.toHaveAttribute('capture');
    });

    it('rejects unsupported photos before processing or uploading', async () => {
        render(<AddItemModal isOpen onClose={() => {}} onSave={() => {}} />);

        fireEvent.change(screen.getByLabelText('Enviar arquivo'), {
            target: { files: [new File(['heic'], 'photo.heic', { type: 'image/heic' })] },
        });

        expect(screen.getByRole('alert')).toHaveTextContent('wardrobe.errors.unsupportedImageType');
        expect(imageMocks.compressImage).not.toHaveBeenCalled();
        expect(storageMocks.uploadImage).not.toHaveBeenCalled();
        expect(screen.queryByRole('button', { name: 'imageCrop.confirm' })).not.toBeInTheDocument();
    });

    it('crops with the framed area before compressing', async () => {
        const user = userEvent.setup();
        const picked = new File(['jpeg'], 'photo.jpg', { type: 'image/jpeg' });
        render(<AddItemModal isOpen onClose={() => {}} onSave={() => {}} />);

        await pickPhoto(user, picked, { crop: true });

        await waitFor(() => expect(imageMocks.cropImage).toHaveBeenCalledWith(picked, CROP_AREA));
        // Order matters: cropping after the resize would waste resolution.
        expect(imageMocks.compressImage).toHaveBeenCalledTimes(1);
        expect(imageMocks.cropImage.mock.invocationCallOrder[0])
            .toBeLessThan(imageMocks.compressImage.mock.invocationCallOrder[0]);
    });

    it('keeps the original framing when the user declines to crop', async () => {
        const user = userEvent.setup();
        render(<AddItemModal isOpen onClose={() => {}} onSave={() => {}} />);

        await pickPhoto(user, new File(['jpeg'], 'photo.jpg', { type: 'image/jpeg' }));

        await screen.findByRole('img', { name: 'wardrobe.addModal.previewAlt' });
        expect(imageMocks.cropImage).not.toHaveBeenCalled();
        expect(imageMocks.compressImage).toHaveBeenCalledTimes(1);
    });

    it('uploads and persists the original plus its thumbnail', async () => {
        const user = userEvent.setup();
        const onSave = vi.fn();
        storageMocks.uploadImage.mockResolvedValue('https://example.com/original.jpg');
        storageMocks.uploadThumbnail.mockResolvedValue('https://example.com/thumb.webp');
        render(<AddItemModal isOpen onClose={() => {}} onSave={onSave} />);

        await pickPhoto(user, new File(['jpeg'], 'photo.jpg', { type: 'image/jpeg' }));
        await screen.findByRole('img', { name: 'wardrobe.addModal.previewAlt' });
        await user.type(screen.getByRole('textbox', { name: 'wardrobe.addModal.name' }), 'Terno azul');
        await user.selectOptions(screen.getByRole('combobox', { name: 'wardrobe.addModal.garmentType' }), 'suit');
        await user.click(screen.getByRole('button', { name: 'wardrobe.addModal.save' }));

        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        expect(storageMocks.uploadImage).toHaveBeenCalledTimes(1);
        expect(storageMocks.uploadThumbnail).toHaveBeenCalledTimes(1);
        expect(onSave.mock.calls[0][0]).toEqual(expect.objectContaining({
            image: 'https://example.com/original.jpg',
            thumbnailUrl: 'https://example.com/thumb.webp',
        }));
    });

    it('keeps description and garment type controls readable in dark mode', () => {
        render(<AddItemModal isOpen onClose={() => {}} onSave={() => {}} />);

        expect(screen.getByRole('textbox', { name: 'wardrobe.addModal.description' }))
            .toHaveClass('bg-white-pure', 'text-grey-dark', 'placeholder:text-grey-medium');
        expect(screen.getByRole('combobox', { name: 'wardrobe.addModal.garmentType' }))
            .toHaveClass('wardrobe-filter-select', 'text-grey-dark');
    });

    it('offers one required type selector with all 48 canonical types', () => {
        render(<AddItemModal isOpen onClose={() => {}} onSave={() => {}} />);

        const select = screen.getByRole('combobox', { name: 'wardrobe.addModal.garmentType' });
        expect(select).toBeRequired();
        expect(screen.getAllByRole('option')).toHaveLength(49);
        expect(screen.getByRole('option', { name: 'wardrobe.types.polo' })).toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'wardrobe.types.dress_shoes' })).toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'wardrobe.types.suit' })).toBeInTheDocument();
    });

    it('loads a legacy subcategory and saves the canonical type and derived category', async () => {
        const user = userEvent.setup();
        const onSave = vi.fn();
        const legacyItem = {
            id: 'legacy-polo',
            name: 'Polo azul',
            image: 'https://example.com/polo.jpg',
            category: 'tops',
            subcategory: 'polo',
            colors: ['Azul'],
            styles: ['Casual'],
        };

        render(<AddItemModal isOpen item={legacyItem} onClose={() => {}} onSave={onSave} />);

        expect(screen.getByRole('combobox', { name: 'wardrobe.addModal.garmentType' })).toHaveValue('polo');
        await user.click(screen.getByRole('button', { name: 'wardrobe.addModal.save' }));

        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        const saved = onSave.mock.calls[0][0];
        expect(saved).toEqual(expect.objectContaining({
            id: 'legacy-polo',
            type: 'polo',
            category: 'tops',
            taxonomyVersion: 1,
        }));
        expect(saved).not.toHaveProperty('subcategory');
    });

    it('drops the stored original when the photo is replaced by another', async () => {
        const user = userEvent.setup();
        const onSave = vi.fn();
        storageMocks.uploadImage.mockResolvedValue('https://example.com/new.jpg');
        storageMocks.uploadThumbnail.mockResolvedValue('https://example.com/new-thumb.webp');
        const cleanedItem = {
            id: 'blazer-1',
            name: 'Blazer',
            image: 'https://example.com/cleaned.jpg',
            originalImageUrl: 'https://example.com/original.jpg',
            type: 'blazer',
            category: 'tops',
            taxonomyVersion: 1,
            colors: ['Azul'],
            styles: ['Casual'],
        };

        render(<AddItemModal isOpen item={cleanedItem} onClose={() => {}} onSave={onSave} />);
        expect(screen.getByRole('button', { name: 'wardrobe.addModal.restoreOriginalPhoto' })).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'common.remove' }));
        await pickPhoto(user, new File(['jpeg'], 'other.jpg', { type: 'image/jpeg' }));
        await screen.findByRole('img', { name: 'wardrobe.addModal.previewAlt' });

        // The stored original belonged to the replaced photo, not this one.
        expect(screen.queryByRole('button', { name: 'wardrobe.addModal.restoreOriginalPhoto' })).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'wardrobe.addModal.save' }));
        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        // Explicitly empty: updateItem spreads over the old item, so a missing
        // key would keep pointing at the old photo.
        expect(onSave.mock.calls[0][0]).toEqual(expect.objectContaining({ originalImageUrl: '' }));
    });
});

describe('AddItemModal AI actions', () => {
    const FILL_IN = 'wardrobe.addModal.analyzeAI';
    const CLEAN = 'wardrobe.addModal.cleanUpPhoto';
    const CLEAN_AGAIN = 'wardrobe.addModal.cleanUpPhotoAgain';
    const RESTORE = 'wardrobe.addModal.restoreOriginalPhoto';
    const SAVE = 'wardrobe.addModal.save';
    const cleanedItem = {
        id: 'blazer-1',
        name: 'Blazer',
        image: 'https://example.com/cleaned.jpg',
        originalImageUrl: 'https://example.com/original.jpg',
        type: 'blazer',
        colors: [],
        styles: [],
    };
    const otherItem = { ...cleanedItem, id: 'polo-1', name: 'Polo', image: 'https://example.com/polo.jpg', originalImageUrl: '', type: 'polo' };
    const button = (name) => screen.getByRole('button', { name });
    const shownPhoto = () => screen.getByRole('img', { name: 'wardrobe.addModal.previewAlt' }).getAttribute('src');
    const nameField = () => screen.getByRole('textbox', { name: 'wardrobe.addModal.name' });
    const modal = (props) => <AddItemModal onClose={() => {}} onSave={() => {}} {...props} />;

    /** Closes the first piece and opens another while the AI is still working. */
    async function openAnotherPieceDuring(user, action, aiCall) {
        let answer;
        aiCall.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
        const { rerender } = render(modal({ isOpen: true, item: cleanedItem }));
        await user.click(button(action));
        await waitFor(() => expect(aiCall).toHaveBeenCalledTimes(1));
        rerender(modal({ isOpen: false, item: null }));
        rerender(modal({ isOpen: true, item: otherItem }));
        // Nor does the other piece look busy with work it never asked for.
        expect(button(CLEAN)).toBeEnabled();
        expect(button(FILL_IN)).toBeEnabled();
        return async (value) => {
            answer(value);
            await new Promise((resolve) => { setTimeout(resolve, 20); });
        };
    }

    beforeEach(() => {
        vi.clearAllMocks();
        storageMocks.uploadImage.mockResolvedValue('https://example.com/new.jpg');
        storageMocks.uploadThumbnail.mockResolvedValue('https://example.com/new-thumb.webp');
        storageMocks.uploadOriginalImage.mockResolvedValue('https://example.com/new-original.jpg');
        geminiMocks.cleanUpPhoto.mockResolvedValue('data:image/png;base64,AAAA');
        imageMocks.flattenOnBackground.mockImplementation(async () => new File(['cleaned'], 'cleaned.jpg', { type: 'image/jpeg' }));
        // Named after its URL, so a test can tell which photo reached the model.
        imageMocks.fileFromUrl.mockImplementation(async (url) => new File([url], url, { type: 'image/jpeg' }));
    });

    it('cleans an already cleaned item again, from its stored original', async () => {
        const user = userEvent.setup();
        const onSave = vi.fn();
        render(<AddItemModal isOpen item={cleanedItem} onClose={() => {}} onSave={onSave} />);
        expect(button(RESTORE)).toBeEnabled();

        await user.click(button(CLEAN_AGAIN));
        await waitFor(() => expect(shownPhoto()).toMatch(/^data:/));

        expect(geminiMocks.cleanUpPhoto).toHaveBeenCalledTimes(1);
        const [source, type] = geminiMocks.cleanUpPhoto.mock.calls[0];
        expect(source.name).toBe(cleanedItem.originalImageUrl);
        expect(type).toBe('blazer');

        await user.click(button(SAVE));
        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        // Still the photo the user took, and not uploaded over itself.
        expect(onSave.mock.calls[0][0]).toEqual(expect.objectContaining({ originalImageUrl: cleanedItem.originalImageUrl }));
        expect(storageMocks.uploadOriginalImage).not.toHaveBeenCalled();
    });

    it('starts over from the photo the user took every time a new photo is cleaned', async () => {
        const user = userEvent.setup();
        const taken = new File(['jpeg'], 'taken.jpg', { type: 'image/jpeg' });
        render(<AddItemModal isOpen onClose={() => {}} onSave={() => {}} />);
        await pickPhoto(user, taken);

        await user.click(await screen.findByRole('button', { name: CLEAN }));
        await user.click(await screen.findByRole('button', { name: CLEAN_AGAIN }));
        await waitFor(() => expect(geminiMocks.cleanUpPhoto).toHaveBeenCalledTimes(2));

        expect(geminiMocks.cleanUpPhoto.mock.calls.map(([source]) => source)).toEqual([taken, taken]);
        await waitFor(() => expect(button(RESTORE)).toBeEnabled());
    });

    it('keeps the photo and both ways forward when cleaning again fails', async () => {
        const user = userEvent.setup();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        geminiMocks.cleanUpPhoto.mockRejectedValue(new Error('model down'));
        render(<AddItemModal isOpen item={cleanedItem} onClose={() => {}} onSave={() => {}} />);

        await user.click(button(CLEAN_AGAIN));

        expect(await screen.findByRole('alert')).toHaveTextContent('wardrobe.errors.cleanupFailed');
        expect(shownPhoto()).toBe(cleanedItem.image);
        expect(button(CLEAN_AGAIN)).toBeEnabled();
        expect(button(RESTORE)).toBeEnabled();
    });

    it('does not put a late photo on the piece opened in the meantime', async () => {
        const answer = await openAnotherPieceDuring(userEvent.setup(), CLEAN_AGAIN, geminiMocks.cleanUpPhoto);

        await answer('data:image/png;base64,AAAA');

        expect(imageMocks.flattenOnBackground).toHaveBeenCalled();
        expect(imageMocks.createWardrobeThumbnail).not.toHaveBeenCalled();
        expect(shownPhoto()).toBe(otherItem.image);
    });

    it('fills in the details of a saved item from the photo it already has', async () => {
        const user = userEvent.setup();
        const onSave = vi.fn();
        geminiMocks.analyzeImage.mockResolvedValue({ name: 'Camiseta azul', type: 'tshirt', color: 'Azul', style: 'Casual', brand: null });
        render(modal({ isOpen: true, item: { ...otherItem, brand: 'John' }, onSave }));

        await user.click(button(FILL_IN));
        await waitFor(() => expect(nameField()).toHaveValue('Camiseta azul'));
        const [photo, language] = geminiMocks.analyzeImage.mock.calls[0];
        expect(photo.name).toBe(otherItem.image);
        expect(language).toBe('pt');

        await user.click(button(SAVE));
        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        expect(onSave.mock.calls[0][0]).toEqual(expect.objectContaining({
            name: 'Camiseta azul',
            type: 'tshirt',
            colors: ['Azul'],
            styles: ['Casual'],
            // What the AI could not see stays as it was.
            brand: 'John',
            image: otherItem.image,
        }));
        // The photo did not change, so there is nothing to upload.
        expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    });

    it('keeps the details when the saved photo cannot be read, and the error to that piece', async () => {
        const user = userEvent.setup();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        imageMocks.fileFromUrl.mockRejectedValue(new Error('offline'));
        const { rerender } = render(modal({ isOpen: true, item: cleanedItem }));

        await user.click(button(FILL_IN));

        expect(await screen.findByRole('alert')).toHaveTextContent('wardrobe.errors.analysisFailed');
        expect(geminiMocks.analyzeImage).not.toHaveBeenCalled();
        expect(nameField()).toHaveValue(cleanedItem.name);
        expect(button(FILL_IN)).toBeEnabled();

        rerender(modal({ isOpen: true, item: otherItem }));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('does not fill in the piece opened in the meantime with a late answer', async () => {
        const answer = await openAnotherPieceDuring(userEvent.setup(), FILL_IN, geminiMocks.analyzeImage);

        await answer({ name: 'Blazer azul', type: 'blazer' });

        expect(nameField()).toHaveValue(otherItem.name);
        expect(screen.getByRole('combobox', { name: 'wardrobe.addModal.garmentType' })).toHaveValue('polo');
    });
});
