/**
 * WeAuto HMLR RBAC Utilities
 *
 * TypeScript definitions for the 5-Level Role-Based Access Control system.
 * These utilities provide type-safe role validation and permission checking.
 *
 * Author: SENTINEL (WeAuto Operations Team)
 * Date: 2026-01-14
 */

/**
 * Role level enumeration.
 * Lower numbers indicate higher privilege.
 */
export enum RoleLevel {
    PLATFORM_ADMIN = 1,  // L1: Global access
    GROUP_ADMIN = 2,     // L2: Dealer group access
    DEALER_ADMIN = 3,    // L3: Single store access
    AI_SPECIALIST = 4,   // L4: AI config only
    SALES_AGENT = 5,     // L5: Read-only + own chats
}

/**
 * Role name strings as stored in Firestore.
 */
export type RoleName =
    | "platform_admin"
    | "group_admin"
    | "dealer_admin"
    | "ai_specialist"
    | "sales_agent";

/**
 * Mapping from role name to role level.
 */
export const ROLE_LEVELS: Record<RoleName, RoleLevel> = {
    platform_admin: RoleLevel.PLATFORM_ADMIN,
    group_admin: RoleLevel.GROUP_ADMIN,
    dealer_admin: RoleLevel.DEALER_ADMIN,
    ai_specialist: RoleLevel.AI_SPECIALIST,
    sales_agent: RoleLevel.SALES_AGENT,
};

/**
 * User profile structure stored in Firestore.
 */
export interface UserProfile {
    uid: string;
    email: string;
    displayName?: string;
    role: RoleName;
    groupId?: string;    // Required for L2-L5
    storeId?: string;    // Required for L3-L5
    createdAt: Date;
    updatedAt: Date;
}

/**
 * Store structure stored in Firestore.
 */
export interface Store {
    id: string;
    name: string;
    groupId: string;
    address?: string;
    createdAt: Date;
}

/**
 * Group structure stored in Firestore.
 */
export interface DealerGroup {
    id: string;
    name: string;
    createdAt: Date;
}

/**
 * Check if a role meets the required permission level.
 * Higher privilege roles (lower numbers) can access resources
 * requiring lower privilege levels (higher numbers).
 *
 * @param userRole - The user's current role
 * @param requiredLevel - The minimum level required for access
 * @returns True if the user has sufficient permission
 *
 * @example
 * hasPermission("group_admin", RoleLevel.DEALER_ADMIN) // true (L2 >= L3)
 * hasPermission("sales_agent", RoleLevel.AI_SPECIALIST) // false (L5 < L4)
 */
export function hasPermission(
    userRole: RoleName,
    requiredLevel: RoleLevel
): boolean {
    const userLevel = ROLE_LEVELS[userRole];
    // Lower level number = higher privilege
    return userLevel <= requiredLevel;
}

/**
 * Check if a user can access resources within a specific group.
 *
 * @param user - The user's profile
 * @param groupId - The group to check access for
 * @returns True if the user can access the group
 */
export function canAccessGroup(user: UserProfile, groupId: string): boolean {
    // Platform Admin can access any group
    if (user.role === "platform_admin") {
        return true;
    }

    // Other roles must be assigned to the group
    return user.groupId === groupId;
}

/**
 * Check if a user can access resources within a specific store.
 * Includes inheritance logic for Group Admins.
 *
 * @param user - The user's profile
 * @param storeId - The store to check access for
 * @param storeGroupId - The group that the store belongs to
 * @returns True if the user can access the store
 */
export function canAccessStore(
    user: UserProfile,
    storeId: string,
    storeGroupId: string
): boolean {
    // Platform Admin can access any store
    if (user.role === "platform_admin") {
        return true;
    }

    // Group Admin can access any store in their group
    if (user.role === "group_admin" && user.groupId === storeGroupId) {
        return true;
    }

    // Other roles must be assigned to the specific store
    return user.storeId === storeId;
}

/**
 * Get the display name for a role.
 *
 * @param role - The role name
 * @returns Human-readable role display name
 */
export function getRoleDisplayName(role: RoleName): string {
    const displayNames: Record<RoleName, string> = {
        platform_admin: "Platform Administrator",
        group_admin: "Group Administrator",
        dealer_admin: "Dealer Administrator",
        ai_specialist: "AI Specialist",
        sales_agent: "Sales/Service Agent",
    };
    return displayNames[role];
}

/**
 * Get the level number for a role.
 *
 * @param role - The role name
 * @returns The role level (1-5)
 */
export function getRoleLevel(role: RoleName): number {
    return ROLE_LEVELS[role];
}

/**
 * Validate that a user profile has the required fields for their role.
 *
 * @param user - The user profile to validate
 * @returns Object with isValid boolean and optional error message
 */
export function validateUserProfile(
    user: Partial<UserProfile>
): { isValid: boolean; error?: string } {
    if (!user.role) {
        return { isValid: false, error: "Role is required" };
    }

    if (!Object.keys(ROLE_LEVELS).includes(user.role)) {
        return { isValid: false, error: `Invalid role: ${user.role}` };
    }

    const level = ROLE_LEVELS[user.role as RoleName];

    // L2+ requires groupId
    if (level >= RoleLevel.GROUP_ADMIN && !user.groupId) {
        return {
            isValid: false,
            error: `groupId is required for role: ${user.role}`,
        };
    }

    // L3+ requires storeId
    if (level >= RoleLevel.DEALER_ADMIN && !user.storeId) {
        return {
            isValid: false,
            error: `storeId is required for role: ${user.role}`,
        };
    }

    return { isValid: true };
}
