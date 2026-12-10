/** Token storage: access token in session storage, refresh token in local storage. */
export interface TokenStore {
  getAccess(): Promise<string | null>;
  getRefresh(): Promise<string | null>;
  set(tokens: { accessToken: string; refreshToken: string }): Promise<void>;
  clear(): Promise<void>;
}

const ACCESS = "tlda.accessToken";
const REFRESH = "tlda.refreshToken";

export const chromeTokenStore: TokenStore = {
  async getAccess() {
    const r = await chrome.storage.session.get(ACCESS);
    return (r[ACCESS] as string | undefined) ?? null;
  },
  async getRefresh() {
    const r = await chrome.storage.local.get(REFRESH);
    return (r[REFRESH] as string | undefined) ?? null;
  },
  async set({ accessToken, refreshToken }) {
    await chrome.storage.session.set({ [ACCESS]: accessToken });
    await chrome.storage.local.set({ [REFRESH]: refreshToken });
  },
  async clear() {
    await chrome.storage.session.remove(ACCESS);
    await chrome.storage.local.remove(REFRESH);
  },
};
