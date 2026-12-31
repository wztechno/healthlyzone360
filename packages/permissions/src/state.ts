import type {
    AppMode,
    BranchId,
    MembershipId,
    MembershipStatus,
    OrganisationId,
    SessionState,
} from '@healthy360/domain-types';

/**
 * The organisation slice of the access state. Present only once the *server* has confirmed an
 * organisation context — a client-selected identifier is never enough (plan §9).
 */
export interface AccessOrganisation {
    readonly id: OrganisationId;
    readonly membershipId: MembershipId;
    readonly membershipStatus: MembershipStatus;
    /** True when this membership is branch-scoped and therefore requires a branch selection. */
    readonly requiresBranchSelection: boolean;
    /**
     * What kind of organisation this is (`kitchen`, `corporate_customer`), as the server names it.
     * It decides which workspaces are *offered*, never what a person may do in one.
     */
    readonly type?: string | undefined;
}

/** One role as the page switch reads it. See {@link AccessState.rolePages}. */
export interface AccessRolePages {
    readonly permissions: ReadonlySet<string>;
    readonly hiddenPages: ReadonlySet<string>;
}

export interface AccessBranch {
    readonly id: BranchId;
    readonly organisationId: OrganisationId;
}

/**
 * Everything the guard kernel is allowed to look at. It is a plain, serialisable snapshot: no
 * functions, no promises, no framework objects, so it can be built in a test in one line.
 */
export interface AccessState {
    /** Build-time application mode (plan §16). */
    readonly mode: AppMode;
    readonly session: SessionState;
    readonly emailVerified: boolean;
    /**
     * True while the person is still carrying a password an administrator chose for them.
     *
     * Optional because it is a fact the guard kernel can do without: a state that omits it is a
     * state with nothing to hold, which is every consumer and every fixture written before AA1.
     */
    readonly mustChangePassword?: boolean | undefined;
    readonly organisation?: AccessOrganisation | undefined;
    readonly branch?: AccessBranch | undefined;
    /**
     * True when the signed-in person has at least one *active* organisation membership.
     * Used by the landing resolver so a pure consumer (no memberships) is not forced through
     * the organisation picker in `all-dev`.
     */
    readonly hasActiveMembership: boolean;
    /** Effective permission keys for (user × organisation × branch), e.g. `organisation.view_current`. */
    readonly permissions: ReadonlySet<string>;
    /**
     * Each role held, with the kitchen pages it hides. Absent while no role hides one. It takes
     * pages off the screen and decides nothing about access: every check in this package reads
     * `permissions`.
     */
    readonly rolePages?: readonly AccessRolePages[] | undefined;
    /** Effective feature entitlement keys, e.g. `feature.multi_branch` (see `FEATURE_CODES`). */
    readonly entitlements: ReadonlySet<string>;
}

/** The three session states, restated locally so consumers need not reach into domain-types. */
export type { SessionState };

export function hasOrganisationContext(state: AccessState): boolean {
    return state.organisation !== undefined && state.organisation.membershipStatus === 'active';
}

export function hasBranchContext(state: AccessState): boolean {
    if (state.branch === undefined) return false;
    if (state.organisation === undefined) return false;
    return state.branch.organisationId === state.organisation.id;
}
