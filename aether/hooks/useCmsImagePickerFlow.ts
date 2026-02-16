import { useCallback, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

type CmsImagePickerTarget = { itemId: string; fieldSlug: string } | null;
type CmsImagePickerAnchor = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
} | null;

type UseCmsImagePickerFlowArgs = {
  userId: string | null;
  canAdminUploadContent: boolean;
  ensureCmsEditorAccess: () => boolean;
  onRequireAuth: () => void;
  setHeaderMenuError: (value: string | null) => void;
  applyImageToDraft: (itemId: string, fieldSlug: string, url: string) => void;
};

export function useCmsImagePickerFlow({
  userId,
  canAdminUploadContent,
  ensureCmsEditorAccess,
  onRequireAuth,
  setHeaderMenuError,
  applyImageToDraft,
}: UseCmsImagePickerFlowArgs) {
  const [cmsImagePickerTarget, setCmsImagePickerTarget] = useState<CmsImagePickerTarget>(null);
  const [cmsImagePickerAnchor, setCmsImagePickerAnchor] = useState<CmsImagePickerAnchor>(null);

  const closeCmsImagePicker = useCallback(() => {
    setCmsImagePickerTarget(null);
    setCmsImagePickerAnchor(null);
  }, []);

  const handleOpenCmsItemImagePicker = useCallback((
    itemId: string,
    fieldSlug: string,
    anchorElement?: HTMLElement | null
  ) => {
    if (!ensureCmsEditorAccess()) return;
    const normalizedItemId = String(itemId || '').trim();
    const normalizedFieldSlug = String(fieldSlug || '').trim();
    if (!normalizedItemId || !normalizedFieldSlug) return;
    if (anchorElement) {
      const rect = anchorElement.getBoundingClientRect();
      setCmsImagePickerAnchor({
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      });
    } else {
      setCmsImagePickerAnchor(null);
    }
    setCmsImagePickerTarget({ itemId: normalizedItemId, fieldSlug: normalizedFieldSlug });
  }, [ensureCmsEditorAccess]);

  const uploadCmsLibraryImageToSupabase = useCallback(async (file: globalThis.File) => {
    if (!userId) {
      onRequireAuth();
      throw new Error('Sign in to upload images.');
    }
    if (!canAdminUploadContent) {
      throw new Error('Only admin accounts can upload images right now.');
    }
    if (!isSupabaseConfigured) {
      throw new Error('Supabase is not configured.');
    }

    const ext = (() => {
      const idx = file.name.lastIndexOf('.');
      if (idx === -1) return '';
      return file.name.slice(idx).toLowerCase();
    })();
    const objectId = typeof crypto?.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const objectPath = `library/users/${userId}/${objectId}${ext}`;

    const { error } = await supabase.storage
      .from('aether-assets')
      .upload(objectPath, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type || undefined,
      });
    if (error) throw error;

    const { data } = supabase.storage.from('aether-assets').getPublicUrl(objectPath);
    const publicUrl = data?.publicUrl ?? '';
    if (!publicUrl) {
      throw new Error('Unable to get public URL for uploaded image.');
    }

    return publicUrl;
  }, [canAdminUploadContent, onRequireAuth, userId]);

  const handleSelectCmsItemImage = useCallback((url: string) => {
    const normalizedUrl = String(url || '').trim();
    if (!normalizedUrl || !cmsImagePickerTarget) return;
    applyImageToDraft(cmsImagePickerTarget.itemId, cmsImagePickerTarget.fieldSlug, normalizedUrl);
    setHeaderMenuError(null);
    closeCmsImagePicker();
  }, [applyImageToDraft, closeCmsImagePicker, cmsImagePickerTarget, setHeaderMenuError]);

  return {
    closeCmsImagePicker,
    cmsImagePickerAnchor,
    cmsImagePickerTarget,
    handleOpenCmsItemImagePicker,
    handleSelectCmsItemImage,
    uploadCmsLibraryImageToSupabase,
  };
}
