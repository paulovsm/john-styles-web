/**
 * Display helpers for the signed-in user. Email/password accounts start with no
 * displayName and no photo, so nothing here may assume either exists.
 */

/** Full name to show, or the email's local part when there is no name yet. */
export function getUserDisplayName(user) {
    const name = user?.displayName?.trim();
    if (name) return name;
    const email = user?.email || '';
    return email.includes('@') ? email.split('@')[0] : email;
}

/** First name for greetings; falls back like getUserDisplayName. */
export function getUserFirstName(user) {
    const name = user?.displayName?.trim();
    if (name) return name.split(/\s+/)[0];
    return getUserDisplayName(user);
}

/** One or two uppercase initials for an avatar, from the name or else the email. */
export function getUserInitials(user) {
    const name = user?.displayName?.trim();
    if (name) {
        const parts = name.split(/\s+/).filter(Boolean);
        const first = parts[0]?.[0] || '';
        const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
        return (first + last).toUpperCase();
    }
    const local = (user?.email || '').split('@')[0].replace(/[^\p{L}\p{N}]/gu, '');
    return local.slice(0, 2).toUpperCase() || '?';
}

/**
 * True when the account signs in with email/password and has not confirmed its
 * address yet. Google/Apple/Facebook accounts are never held back here — the
 * server only enforces verification for the `password` provider too.
 */
export function needsEmailVerification(user) {
    if (!user || user.emailVerified) return false;
    return (user.providerData || []).some((p) => p?.providerId === 'password');
}
