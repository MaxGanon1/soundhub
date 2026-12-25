import giftXvii from '@renderer/assets/gifts/gift_xvii.webp'
import giftEmt from '@renderer/assets/gifts/gift_emt.webp'
import giftAxe from '@renderer/assets/gifts/gift_axe.webp'
import giftScam from '@renderer/assets/gifts/gift_scam.webp'
import giftEye from '@renderer/assets/gifts/gift_eye.webp'
import giftMask from '@renderer/assets/gifts/gift_mask.webp'

export const GIFT_ASSET_MAP: Record<string, string> = {
  gift_xvii: giftXvii,
  gift_emt: giftEmt,
  gift_axe: giftAxe,
  gift_scam: giftScam,
  gift_eye: giftEye,
  gift_mask: giftMask
}

export function resolveGiftImage(imageKey?: string | null, imageData?: string | null): string | undefined {
  if (imageData && (imageData.startsWith('data:image/') || imageData.startsWith('https://'))) {
    return imageData
  }
  if (imageKey && GIFT_ASSET_MAP[imageKey]) {
    return GIFT_ASSET_MAP[imageKey]
  }
  return undefined
}
