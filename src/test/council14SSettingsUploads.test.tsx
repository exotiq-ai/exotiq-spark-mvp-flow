import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AvatarUpload } from '@/components/dashboard/settings/AvatarUpload';
import { CompanyLogoUpload } from '@/components/shared/CompanyLogoUpload';

// Council round 14, implementer S: the profile photo and company logo uploads, and three dialog details.
//  - opus-C R13-1: a replaced photo goes to a new name, so its address changes and every place showing it
//    fetches it again; the old file is removed only after the profile points at the new one.
//  - opus-C R13-6: the file input is cleared once a file is read, so the same file can be picked again.
//  - opus-C R13-7: "Company logo" is a title for the Upload / Remove group, not a <label> for nothing.
// Round 15:
//  - sonnet-C R14-2: the logo picker clears its input as soon as a file is read, as the photo picker does, so a
//    rejected logo picked again (after shrinking it under the same name) still fires a change.
//  - sonnet-C R14-1, fable-C R14-1, opus-C R14-3: the logo preview sits on the header's light plate in the dark
//    theme, so a dark logo on a transparent ground can be seen where it is managed.

const state = vi.hoisted(() => ({
  log: [] as string[],
  uploadError: null as { message: string } | null,
  updateError: null as { message: string } | null,
  toast: (() => {}) as (t: { title?: string; description?: string; variant?: string }) => void,
  user: { id: 'u1', email: 'alex@example.test' },
  logoUrl: null as string | null,
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: (t: never) => state.toast(t) }) }));
vi.mock('@/contexts/TeamContext', () => ({
  useTeam: () => ({ currentTeam: { id: 'team-1', name: 'Example Rentals', logo_url: state.logoUrl }, refreshTeam: async () => {} }),
}));
vi.mock('@/integrations/supabase/client', () => {
  const storage = {
    from: (bucket: string) => ({
      upload: async (path: string) => {
        state.log.push(`upload ${path}`);
        return { error: state.uploadError };
      },
      getPublicUrl: (path: string) => ({
        data: { publicUrl: `https://files.example.test/storage/v1/object/public/${bucket}/${path}` },
      }),
      remove: async (paths: string[]) => {
        state.log.push(`remove ${paths.join(',')}`);
        return { error: null };
      },
    }),
  };
  const from = (table: string) => ({
    update: (values: { avatar_url?: string | null; logo_url?: string | null }) => ({
      eq: async () => {
        state.log.push(`update ${table} ${'logo_url' in values ? values.logo_url : values.avatar_url}`);
        return { error: state.updateError };
      },
    }),
  });
  const channel = () => ({ on: () => ({ subscribe: () => ({}) }) });
  return { supabase: { storage, from, channel, removeChannel: () => {}, auth: { getUser: async () => ({ data: { user: state.user } }) } } };
});

const OLD_URL = 'https://files.example.test/storage/v1/object/public/user-avatars/u1/avatar.jpg';

const toasts: { title?: string; description?: string; variant?: string }[] = [];

const renderAvatar = (currentAvatarUrl: string | null, onAvatarChange = vi.fn()) => {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const view = render(
    <QueryClientProvider client={queryClient}>
      <AvatarUpload currentAvatarUrl={currentAvatarUrl} displayName="Alex Example" onAvatarChange={onAvatarChange} />
    </QueryClientProvider>,
  );
  const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
  // The browser fires no change event for the file already in the input; the component must clear it.
  const cleared = vi.fn();
  Object.defineProperty(input, 'value', { configurable: true, get: () => '', set: cleared });
  return { ...view, input, cleared, onAvatarChange, invalidate };
};

const photo = () => new File(['photo-bytes'], 'portrait.jpg', { type: 'image/jpeg' });
const pick = (input: HTMLInputElement, file: File) => fireEvent.change(input, { target: { files: [file] } });

beforeEach(() => {
  state.log.length = 0;
  state.uploadError = null;
  state.updateError = null;
  state.logoUrl = null;
  toasts.length = 0;
  state.toast = (t) => toasts.push(t);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('profile photo: a replaced photo is a new file (opus-C R13-1)', () => {
  it('uploads to a new name, points the profile at it, then removes the old file', async () => {
    const { input, onAvatarChange, invalidate } = renderAvatar(OLD_URL);
    pick(input, photo());
    fireEvent.click(await screen.findByRole('button', { name: 'Save photo' }));
    await waitFor(() => expect(onAvatarChange).toHaveBeenCalledTimes(1));

    const [upload, update, remove] = state.log;
    expect(state.log).toHaveLength(3);
    expect(upload).toMatch(/^upload u1\/avatar-\d+\.jpg$/);
    const newPath = upload.replace('upload ', '');
    expect(newPath).not.toBe('u1/avatar.jpg');
    const newUrl = `https://files.example.test/storage/v1/object/public/user-avatars/${newPath}`;
    expect(update).toBe(`update profiles ${newUrl}`);
    expect(remove).toBe('remove u1/avatar.jpg');

    // The address changes, so My account, the header and the sidebar all show the new photo.
    expect(onAvatarChange).toHaveBeenCalledWith(newUrl);
    expect(newUrl).not.toBe(OLD_URL);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['profile', 'u1'] });
    expect(toasts.at(-1)?.title).toBe('Photo updated');
  });

  it('keeps the old photo and the profile untouched when the upload fails', async () => {
    state.uploadError = { message: 'The storage service is unavailable' };
    const { input, onAvatarChange } = renderAvatar(OLD_URL);
    pick(input, photo());
    fireEvent.click(await screen.findByRole('button', { name: 'Save photo' }));
    await waitFor(() => expect(toasts.at(-1)?.variant).toBe('destructive'));

    expect(state.log).toHaveLength(1);
    expect(state.log[0]).toMatch(/^upload /);
    expect(onAvatarChange).not.toHaveBeenCalled();
    expect(toasts.at(-1)).toMatchObject({ title: 'Upload failed', description: 'The storage service is unavailable' });
  });

  it('keeps the old file when the profile cannot be updated, and drops the new one', async () => {
    state.updateError = { message: 'Profile is read-only' };
    const { input, onAvatarChange } = renderAvatar(OLD_URL);
    pick(input, photo());
    fireEvent.click(await screen.findByRole('button', { name: 'Save photo' }));
    await waitFor(() => expect(toasts.at(-1)?.variant).toBe('destructive'));

    const newPath = state.log[0].replace('upload ', '');
    expect(state.log).toEqual([state.log[0], expect.stringMatching(/^update profiles /), `remove ${newPath}`]);
    expect(state.log).not.toContain('remove u1/avatar.jpg');
    expect(onAvatarChange).not.toHaveBeenCalled();
    expect(toasts.at(-1)?.description).toBe('Profile is read-only');
  });

  it('removes nothing for a photo address that is not one of ours', async () => {
    const { input, onAvatarChange } = renderAvatar('https://images.example.test/people/alex.jpg');
    pick(input, photo());
    fireEvent.click(await screen.findByRole('button', { name: 'Save photo' }));
    await waitFor(() => expect(onAvatarChange).toHaveBeenCalledTimes(1));
    expect(state.log.filter((l) => l.startsWith('remove'))).toEqual([]);
  });
});

describe('profile photo: removing it', () => {
  it('clears the profile first, then removes the file, and says "Photo removed"', async () => {
    const { onAvatarChange, invalidate } = renderAvatar(OLD_URL);
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    await waitFor(() => expect(onAvatarChange).toHaveBeenCalledWith(null));
    expect(state.log).toEqual(['update profiles null', 'remove u1/avatar.jpg']);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['profile', 'u1'] });
    expect(toasts.at(-1)?.title).toBe('Photo removed');
  });

  it('keeps the file and gives a plain failure title when the profile cannot be cleared', async () => {
    state.updateError = { message: 'Profile is read-only' };
    const { onAvatarChange } = renderAvatar(OLD_URL);
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    await waitFor(() => expect(toasts.at(-1)?.variant).toBe('destructive'));
    expect(state.log).toEqual(['update profiles null']);
    expect(onAvatarChange).not.toHaveBeenCalled();
    expect(toasts.at(-1)).toMatchObject({ title: "Couldn't remove the photo", description: 'Profile is read-only' });
    expect(toasts.map((t) => t.title)).not.toContain('Error');
  });
});

describe('profile photo: the same file can be picked again (opus-C R13-6)', () => {
  it('clears the input once the photo is read, so Cancel then the same photo opens the preview again', async () => {
    const { input, cleared } = renderAvatar(OLD_URL);
    const file = photo();
    pick(input, file);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(cleared).toHaveBeenCalledWith('');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    cleared.mockClear();
    pick(input, file);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(cleared).toHaveBeenCalledWith('');
  });

  it('clears the input after a rejected file too', () => {
    const { input, cleared } = renderAvatar(null);
    pick(input, new File(['text'], 'notes.txt', { type: 'text/plain' }));
    expect(toasts.at(-1)?.title).toBe('Invalid file type');
    expect(cleared).toHaveBeenCalledWith('');

    cleared.mockClear();
    const big = new File(['x'], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 });
    pick(input, big);
    expect(toasts.at(-1)?.title).toBe('File too large');
    expect(cleared).toHaveBeenCalledWith('');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('company logo: the title names the Upload / Remove group (opus-C R13-7)', () => {
  it('in Settings → Business: no <label> tied to nothing; the buttons sit in a group named "Company logo"', () => {
    const { container } = render(<CompanyLogoUpload label="Company logo" />);
    expect(container.querySelector('label')).toBeNull();
    const group = screen.getByRole('group', { name: 'Company logo' });
    expect(within(group).getByRole('button', { name: /Upload logo/ })).toBeInTheDocument();
    // Still the same look as the field labels beside it.
    expect(screen.getByText('Company logo').className).toContain('text-sm font-medium leading-none');
  });

  it('in the compact (onboarding) form as well', () => {
    const { container } = render(<CompanyLogoUpload compact label="Company logo" />);
    expect(container.querySelector('label')).toBeNull();
    const group = screen.getByRole('group', { name: /^Company logo/ });
    expect(within(group).getByRole('button', { name: /Upload logo/ })).toBeInTheDocument();
  });
});

const renderLogo = () => {
  const view = render(<CompanyLogoUpload label="Company logo" />);
  const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
  const cleared = vi.fn(() => state.log.push('clear'));
  Object.defineProperty(input, 'value', { configurable: true, get: () => '', set: cleared });
  return { ...view, input, cleared };
};

describe('company logo: the same file can be picked again (sonnet-C R14-2)', () => {
  it('clears the input after a rejected type or size', () => {
    const { input, cleared } = renderLogo();
    pick(input, new File(['text'], 'logo.txt', { type: 'text/plain' }));
    expect(toasts.at(-1)?.title).toBe('Invalid file type');
    expect(cleared).toHaveBeenCalledWith('');

    cleared.mockClear();
    const big = new File(['x'], 'logo.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 3 * 1024 * 1024 });
    pick(input, big);
    expect(toasts.at(-1)?.title).toBe('File too large');
    expect(cleared).toHaveBeenCalledWith('');
    expect(state.log.filter((l) => l !== 'clear')).toEqual([]);
  });

  it('clears it once, as soon as the file is read, before uploading', async () => {
    const { input, cleared } = renderLogo();
    pick(input, new File(['png-bytes'], 'logo.png', { type: 'image/png' }));
    await waitFor(() => expect(toasts.at(-1)?.title).toBe('Logo uploaded'));
    expect(cleared).toHaveBeenCalledTimes(1);
    expect(state.log[0]).toBe('clear');
    expect(state.log[1]).toMatch(/^upload u1\/logo-\d+\.png$/);
  });
});

describe('company logo preview: a light plate in the dark theme (sonnet-C R14-1, fable-C R14-1, opus-C R14-3)', () => {
  /** jsdom never loads an image; this one loads at once, so the preview shows the logo, not the fallback. */
  class LoadedImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    referrerPolicy = '';
    set src(_value: string) {
      queueMicrotask(() => this.onload?.());
    }
  }

  it('the logo sits on the header\'s plate under dark:, and the light theme is as it was', async () => {
    vi.stubGlobal('Image', LoadedImage);
    state.logoUrl = 'https://files.example.test/storage/v1/object/public/dashboard-banners/u1/logo-1.png';
    const { container } = render(<CompanyLogoUpload label="Company logo" />);
    await waitFor(() => expect(container.querySelector('img')).not.toBeNull());
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(state.logoUrl);
    const cls = img.className.split(/\s+/);
    expect(cls).toContain('dark:bg-logo-plate');
    // No ground in the light theme (it shows the page, as before).
    expect(cls.filter((c) => c.startsWith('bg-'))).toEqual([]);
  });

  it('no plate without a logo: the empty preview keeps its muted ground', () => {
    const { container } = render(<CompanyLogoUpload label="Company logo" />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).not.toContain('logo-plate');
  });

  it('in the compact (onboarding) form as well', async () => {
    vi.stubGlobal('Image', LoadedImage);
    state.logoUrl = 'https://files.example.test/storage/v1/object/public/dashboard-banners/u1/logo-1.png';
    const { container } = render(<CompanyLogoUpload compact label="Company logo" />);
    await waitFor(() => expect(container.querySelector('img')).not.toBeNull());
    expect((container.querySelector('img') as HTMLImageElement).className).toContain('dark:bg-logo-plate');
  });
});

const source = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8');

describe('dialog details', () => {
  it('Record payment: the security-deposit badge is 12 px and reads a sentence-case label (fable-B R13-7)', () => {
    const src = source('components/dialogs/RecordPaymentDialog.tsx');
    expect(src).not.toContain('text-[10px]');
    expect(src).not.toMatch(/capitalize">\{financials\.securityStatus\}/);
    expect(src).toContain('{depositStatusBadge(financials.securityStatus).label}');
  });

  it('Terms re-acceptance: the "Updated …" line is 12 px (opus-C)', () => {
    const src = source('components/legal/TermsReacceptanceGate.tsx');
    expect(src).not.toContain('text-[11px]');
    expect(src).toMatch(/<span className="block text-xs">\s*Updated \{LEGAL_DOCS\[t\]\.lastUpdated\}/);
  });

  it('New conversation: sentence case on the group-name example and the start button (opus-C, fable-C)', () => {
    const src = source('components/messaging/NewConversationDialog.tsx');
    expect(src).toContain('placeholder="e.g., Fleet team"');
    expect(src).not.toContain('Fleet Team');
    expect(src).toContain("'Start chat'");
    expect(src).not.toContain('Start Chat');
  });
});
