import type { TwoFactorMethod } from '@configs/Auth.constants';
import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { LoginNotice } from './LoginNotice.rules';

/** The account's profile image; the thumbnail is the small one shown in menus, null when none was made. */
export interface AccountAvatar {
  url: string;
  thumbnailUrl: string | null;
}

/** `GET /auth/me` (SPEC §9). */
export interface CurrentUser {
  id: string;
  email: string;
  displayName: string;
  role: string;
  twoFactorEnabled: boolean;
  /** Null while 2FA is off. */
  twoFactorMethod: TwoFactorMethod | null;
  /** Null while the account has no image. */
  avatar: AccountAvatar | null;
  /** Effective `subject:action` permissions of the account, as `GET /auth/me` lists them. */
  permissions: string[];
}

/**
 * `unknown` until the silent refresh on app start settles, so protected
 * pages show a loading state instead of flashing the login page.
 */
export type SessionStatus = 'unknown' | 'authenticated' | 'anonymous';

/** Whose session this is: an account signed in with a password, or a reviewer admitted by a pass. */
export type SessionKind = 'account' | 'reviewer';

/** What a reviewer entry or a pass renewal grants (the pass itself stays in its HttpOnly cookie). */
export interface ReviewerGrant {
  accessToken: string;
  /** Subjects the reviewer role may read; empty for an account session. */
  readableSubjects: string[];
}

export interface AuthState {
  status: SessionStatus;
  sessionKind: SessionKind;
  readableSubjects: string[];
  /** In memory only (D14): never persisted, never in browser storage. */
  accessToken: string | null;
  user: CurrentUser | null;
  /** Why the session ended, shown once on the sign-in page (e.g. password changed). */
  endNotice: LoginNotice | null;
}

const initialState: AuthState = {
  status: 'unknown',
  sessionKind: 'account',
  readableSubjects: [],
  accessToken: null,
  user: null,
  endNotice: null,
};

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    /** A token from login or refresh, before /me has answered. */
    accessTokenReceived(state, action: PayloadAction<string>) {
      state.accessToken = action.payload;
    },
    /**
     * A reviewer entry, a renewed pass or a restored pass: the session is a
     * reviewer's, with no account profile (`user` stays null).
     */
    reviewerGrantReceived(state, action: PayloadAction<ReviewerGrant>) {
      state.status = 'authenticated';
      state.sessionKind = 'reviewer';
      state.accessToken = action.payload.accessToken;
      state.readableSubjects = action.payload.readableSubjects;
      state.user = null;
      state.endNotice = null;
    },
    signedIn(state, action: PayloadAction<CurrentUser>) {
      state.status = 'authenticated';
      state.user = action.payload;
      state.endNotice = null;
    },
    /** The user as the server answered after a profile change, so every reader updates without a reload. */
    currentUserReplaced(state, action: PayloadAction<CurrentUser>) {
      state.user = action.payload;
    },
    /**
     * Sign-out, a failed refresh, or no session on app start. The optional
     * notice tells the sign-in page why (it survives the route guard's redirect).
     */
    signedOut(_state, action: PayloadAction<LoginNotice | undefined>) {
      return {
        status: 'anonymous',
        sessionKind: 'account',
        readableSubjects: [],
        accessToken: null,
        user: null,
        endNotice: action.payload ?? null,
      } satisfies AuthState;
    },
  },
  selectors: {
    selectSessionStatus: (state) => state.status,
    selectAccessToken: (state) => state.accessToken,
    selectSessionKind: (state) => state.sessionKind,
    selectReadableSubjects: (state) => state.readableSubjects,
    selectCurrentUser: (state) => state.user,
    selectEndNotice: (state) => state.endNotice,
  },
});

export const {
  accessTokenReceived,
  currentUserReplaced,
  reviewerGrantReceived,
  signedIn,
  signedOut,
} = authSlice.actions;
export const {
  selectSessionStatus,
  selectAccessToken,
  selectSessionKind,
  selectReadableSubjects,
  selectCurrentUser,
  selectEndNotice,
} = authSlice.selectors;
