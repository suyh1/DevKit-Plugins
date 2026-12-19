export const icoSizes = [16,32,48] as const;
export const manifestSizes = [192,512] as const;
export const touchSize = 180;
export const faviconSizes = [...icoSizes,touchSize,...manifestSizes] as const;
