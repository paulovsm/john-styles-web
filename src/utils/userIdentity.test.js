import { describe, expect, it } from 'vitest';
import { getUserDisplayName, getUserFirstName, getUserInitials, needsEmailVerification } from './userIdentity';

describe('user identity helpers', () => {
    it('prefers the display name and never falls back to a fixed "User"', () => {
        expect(getUserDisplayName({ displayName: 'Ana Souza', email: 'ana@x.com' })).toBe('Ana Souza');
        expect(getUserDisplayName({ displayName: '', email: 'ana.souza@x.com' })).toBe('ana.souza');
        expect(getUserFirstName({ displayName: 'Ana  Maria Souza' })).toBe('Ana');
        expect(getUserFirstName({ email: 'ana@x.com' })).toBe('ana');
    });

    it('builds initials from the name, or else from the email', () => {
        expect(getUserInitials({ displayName: 'ana maria souza' })).toBe('AS');
        expect(getUserInitials({ displayName: 'Ana' })).toBe('A');
        expect(getUserInitials({ displayName: null, email: 'jo.silva@x.com' })).toBe('JO');
        expect(getUserInitials({})).toBe('?');
    });

    it('requires verification only for unconfirmed email/password accounts', () => {
        const password = [{ providerId: 'password' }];
        expect(needsEmailVerification(null)).toBe(false);
        expect(needsEmailVerification({ emailVerified: false, providerData: password })).toBe(true);
        expect(needsEmailVerification({ emailVerified: true, providerData: password })).toBe(false);
        expect(needsEmailVerification({ emailVerified: false, providerData: [{ providerId: 'google.com' }] })).toBe(false);
        expect(needsEmailVerification({ emailVerified: false, providerData: [{ providerId: 'facebook.com' }] })).toBe(false);
    });
});
