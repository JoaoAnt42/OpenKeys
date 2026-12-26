import { devices } from '@playwright/test';

const { userAgent, isMobile, hasTouch, deviceScaleFactor } = devices['Pixel 7'];
const phone = { userAgent, isMobile, hasTouch, deviceScaleFactor };

export const PORTRAIT = { width: 360, height: 740 };
export const LANDSCAPE = { width: 800, height: 336 };
export const phonePortrait = { ...phone, viewport: PORTRAIT };
export const phoneLandscape = { ...phone, viewport: LANDSCAPE };
