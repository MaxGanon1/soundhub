import type { ImageSourcePropType } from 'react-native'

const GIFT_ASSET_MAP: Record<string, ImageSourcePropType> = {
  gift_xvii: require('../../assets/gifts/gift_xvii.png'),
  gift_emt: require('../../assets/gifts/gift_emt.png'),
  gift_axe: require('../../assets/gifts/gift_axe.png'),
  gift_scam: require('../../assets/gifts/gift_scam.png'),
  gift_eye: require('../../assets/gifts/gift_eye.png'),
  gift_mask: require('../../assets/gifts/gift_mask.png')
}

export function resolveGiftImageSource(
  imageKey?: string | null,
  imageData?: string | null
): ImageSourcePropType | null {
  if (imageData && (imageData.startsWith('data:image/') || imageData.startsWith('https://'))) {
    return { uri: imageData }
  }
  if (imageKey && GIFT_ASSET_MAP[imageKey]) {
    return GIFT_ASSET_MAP[imageKey]
  }
  return null
}
