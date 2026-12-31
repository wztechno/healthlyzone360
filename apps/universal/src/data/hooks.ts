import { apiFailure, asApiFailure } from '@healthy360/api-client';
import type {
    ApiFailure,
    EmailVerificationStatus,
    LoginRequest,
    LoginResult,
    MeResponse,
    PasswordConfirmationResult,
    PasswordResetRequest,
    RegisterRequest,
    RegisterResult,
    ResendVerificationResult,
    SetContextRequest,
    TwoFactorChallengeRequest,
    UpdatePasswordRequest,
} from '@healthy360/api-client';
import type { ActiveContext, Device, DeviceId } from '@healthy360/domain-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import { forgetListMemory } from '../features/kitchen-admin/list-memory.ts';
import { clearResumeIntent } from '../features/marketplace/resume-intent.ts';
import { clearAllSessionDrafts } from '../navigation/session-draft.ts';
import { appGuestTokenStore } from '../session/guest-storage.ts';
import { useRepositories, useRepositoryContext } from './repository-provider.tsx';
import { queryKeys } from './query-keys.ts';

/**
 * The session token, observed reactively. A plain `tokenStore.get()` during render goes stale the
 * moment a login mutation writes the token — nothing above would re-render, the `me` query would
 * stay disabled, and the session would never leave `anonymous` (it did not, until this hook).
 */
export function useSessionToken(): string | null {
    const { tokenStore } = useRepositoryContext();
    return useSyncExternalStore(
        tokenStore.subscribe,
        () => tokenStore.get(),
        () => tokenStore.get(),
    );
}

/**
 * One hook per repository operation.
 *
 * Screens call these and never a repository directly, so the retry policy, the cache invalidation
 * and the failure narrowing are written once. `asApiFailure` is applied at this boundary so a
 * screen's `error` is always an `ApiFailure | null` and never a bare `Error`.
 */

/**
 * An error a hook settled with, as the shape every error surface in the app renders.
 *
 * The fallback is the whole point of the function. `asApiFailure` answers `null` for anything
 * that is not an `ApiError` or a bare failure — a `TypeError` from a mapper, a bug in a hook, a
 * rejection from an `onSuccess` effect — and a screen reading that `null` renders *nothing at
 * all*: the editor kept its "Unsaved changes" heading, the alert region stayed empty, and a
 * write that failed was indistinguishable from a button nobody pressed. Projecting the
 * uninterpretable onto `server` is the rule `mapErrorEnvelope` already follows for a response it
 * cannot parse, and the message is left to the fallback rather than to the exception's text,
 * which is written for a stack trace and not for a person.
 */
export function toFailure(error: unknown): ApiFailure | null {
    if (error === null || error === undefined) return null;
    return asApiFailure(error) ?? apiFailure('server');
}

// ── queries ─────────────────────────────────────────────────────────────────────────────────────

export function useMeQuery(): UseQueryResult<MeResponse> {
    const { repositories } = useRepositoryContext();
    const hasToken = useSessionToken() !== null;

    return useQuery({
        queryKey: queryKeys.me(),
        // Asking `me()` with no token would be a guaranteed 401 on every cold start.
        enabled: repositories !== null && hasToken,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.session.me();
        },
        /*
         * An administrator can change what somebody may do while they are signed in. The server
         * applies it at once; this is how soon the menu, the tiles and the open page follow. Only
         * while the window is looked at, and only for a member of an organisation: nobody edits a
         * shopper's permissions.
         */
        refetchInterval: (query) => (isStaffSession(query.state.data) ? ME_REFRESH_MS : false),
        refetchOnWindowFocus: (query) => isStaffSession(query.state.data),
    });
}

/** How often a member's session is read again, so a changed role reaches an open screen. */
export const ME_REFRESH_MS = 60_000;

function isStaffSession(me: MeResponse | undefined): boolean {
    return (me?.memberships.length ?? 0) > 0;
}

export function useDevicesQuery(enabled = true): UseQueryResult<readonly Device[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.devices(),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.devices.list();
        },
    });
}

export function useEmailVerificationQuery(
    enabled: boolean,
): UseQueryResult<EmailVerificationStatus> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.emailVerification(),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.auth.verifyEmailStatus();
        },
    });
}

// ── mutations ───────────────────────────────────────────────────────────────────────────────────

export function useLoginMutation(): UseMutationResult<LoginResult, unknown, LoginRequest> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (request: LoginRequest) => repositories.auth.login(request),
        onSuccess: async (result) => {
            // A two-factor challenge is not a session yet; refetching `me` would 401.
            if (result.status === 'authenticated') {
                // Signing in ends the guest identity (plan Phase G1). Two credentials for one
                // person is one credential too many: the guest token would keep resolving, and the
                // cached guest session would keep a name, a contact and a delivery address on a
                // device whose owner is now a signed-in account holder with a real one.
                appGuestTokenStore.clear();
                queryClient.removeQueries({ queryKey: queryKeys.guest.all() });
                await queryClient.invalidateQueries({ queryKey: queryKeys.me() });
            }
        },
    });
}

export function useTwoFactorChallengeMutation() {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (request: TwoFactorChallengeRequest) =>
            repositories.auth.challengeTwoFactor(request),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: queryKeys.me() });
        },
    });
}

export function useRegisterMutation(): UseMutationResult<RegisterResult, unknown, RegisterRequest> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (request: RegisterRequest) => repositories.auth.register(request),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: queryKeys.me() });
        },
    });
}

export function useLogoutMutation(): UseMutationResult<void, unknown, void> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: () => repositories.auth.logout(),
        onSuccess: () => {
            // Everything in the cache belonged to the session that has just ended.
            queryClient.clear();
            // So did everything the tab was holding for them: a half-set-up plan, a closure note, a
            // basket add waiting on a sign-in, the page to come back to. Left behind, the next
            // person to sign in on this tab would be offered the previous one's (AUTH-13, AUTH-15).
            // Here rather than at each sign-out button, so every way of signing out — the account
            // page, the workspace chrome, "wrong person" on the verification card — does it.
            clearAllSessionDrafts();
            clearResumeIntent();
            // The admin lists' remembered search, page and last-opened row belong to this person.
            forgetListMemory();
        },
    });
}

export function useForgotPasswordMutation(): UseMutationResult<void, unknown, { email: string }> {
    const repositories = useRepositories();
    return useMutation({
        mutationFn: (request: { email: string }) => repositories.auth.requestPasswordReset(request),
    });
}

export function useResetPasswordMutation(): UseMutationResult<void, unknown, PasswordResetRequest> {
    const repositories = useRepositories();
    return useMutation({
        mutationFn: (request: PasswordResetRequest) => repositories.auth.resetPassword(request),
    });
}

/**
 * Replace the password from inside a live session.
 *
 * `/me` is invalidated on success because `must_change_password` is the thing that changed: without
 * the refetch the landing resolver keeps holding the person on the very screen they just finished.
 */
export function useUpdatePasswordMutation(): UseMutationResult<
    void,
    unknown,
    UpdatePasswordRequest
> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (request: UpdatePasswordRequest) => repositories.auth.updatePassword(request),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: queryKeys.me() });
        },
    });
}

export function useResendVerificationMutation(): UseMutationResult<
    ResendVerificationResult,
    unknown,
    void
> {
    const repositories = useRepositories();
    return useMutation({ mutationFn: () => repositories.auth.resendVerification() });
}

export function useRecheckVerificationMutation(): UseMutationResult<
    EmailVerificationStatus,
    unknown,
    void
> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: () => repositories.auth.verifyEmailStatus(),
        onSuccess: async (status) => {
            if (status.verified) {
                await queryClient.invalidateQueries({ queryKey: queryKeys.me() });
            }
        },
    });
}

export function useSetContextMutation(): UseMutationResult<
    ActiveContext,
    unknown,
    SetContextRequest
> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (request: SetContextRequest) => repositories.context.setContext(request),
        onSuccess: async (context) => {
            // Write the server-confirmed context into the cached `me` SYNCHRONOUSLY. The
            // navigation that follows this mutation reads the cache immediately; leaving the
            // update to an invalidation refetch races it, and the picker screens bounce back to
            // /select-organisation off the stale `activeContext: null` (they did).
            queryClient.setQueryData(queryKeys.me(), (old: MeResponse | undefined) =>
                old === undefined ? old : { ...old, activeContext: context },
            );
            // The permission set has changed, so anything scoped by it is now wrong. The refetch
            // confirms the optimistically written context in the background.
            void queryClient.invalidateQueries({ queryKey: queryKeys.me() });
            await queryClient.invalidateQueries({ queryKey: queryKeys.devices() });
        },
    });
}

export function useConfirmPasswordMutation(): UseMutationResult<
    PasswordConfirmationResult,
    unknown,
    { password: string }
> {
    const repositories = useRepositories();
    return useMutation({
        mutationFn: (request: { password: string }) => repositories.auth.confirmPassword(request),
    });
}

/**
 * Every session but this one, as one press. It is the same `DELETE` per session rather than a new
 * endpoint: a step-up refusal comes back on the first, and a retry only finds what is left.
 */
export function useRevokeOtherDevicesMutation(): UseMutationResult<
    void,
    unknown,
    readonly DeviceId[]
> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (deviceIds: readonly DeviceId[]) => {
            await Promise.all(deviceIds.map((id) => repositories.devices.revoke(id)));
        },
        onSettled: async () => {
            await queryClient.invalidateQueries({ queryKey: queryKeys.devices() });
        },
    });
}

export function useRevokeDeviceMutation(): UseMutationResult<void, unknown, DeviceId> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (deviceId: DeviceId) => repositories.devices.revoke(deviceId),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: queryKeys.devices() });
        },
    });
}
