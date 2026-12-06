// ============================================================
// Real ARROW EXIM product photos the bot can send on WhatsApp.
//
// The bot asks for a photo with [[PHOTO key]]; the server sends the
// matching image with a caption and the product page link. Images are
// the main photos of the arrowexim.com (Wix Stores) products.
// ============================================================

export interface ProductPhoto {
  caption: string
  image: string
  url: string
}

const IMG = (id: string) => `https://static.wixstatic.com/media/759fb9_${id}`
const PAGE = (slug: string) => `https://www.arrowexim.com/product-page/${slug}`

export const PRODUCT_PHOTOS: Record<string, ProductPhoto> = {
  straight: { caption: 'Raw Indian straight bundles, natural 1B', image: IMG('62a23573beaf4cb0ad6a6e533539ddb6~mv2.jpg'), url: PAGE('raw-indian-straight-hair-bundles') },
  wavy: { caption: 'Raw Indian wavy bundles, natural 1B', image: IMG('1c504e97bb0042039592bfbac401748d~mv2.jpg'), url: PAGE('raw-wavy-hair-extensions') },
  curly: { caption: 'Raw Indian curly bundles, natural 1B', image: IMG('12204747015d4c4c8e99a284ffa7f842~mv2.jpg'), url: PAGE('raw-curly-hair-extensions') },
  deep_wave: { caption: 'Raw Indian deep wave bundles', image: IMG('32279e300adc476781e64a179f66db32~mv2.jpg'), url: PAGE('raw-deep-wavy-hair-extensions') },
  kinky_straight: { caption: 'Kinky straight bundles', image: IMG('07d44d81c62c4b8982bf6b33e0500ea3~mv2.jpg'), url: PAGE('kinky-straight-bundles-human-hair') },
  double_drawn: { caption: 'Double drawn bundles, full thick ends', image: IMG('2b8aec3e12f54f3cae464fb7b7e305f7~mv2.jpg'), url: PAGE('double-drawn-human-hair-bundles') },
  straight_613: { caption: '613 blonde straight', image: IMG('ecfbe42f59f64b8ca8f90756d35ffb68~mv2.jpg'), url: PAGE('613-blonde-hair-extension-straight') },
  wavy_613: { caption: '613 blonde wavy', image: IMG('01299b22f77b4a20b9590ec81a225d99~mv2.jpg'), url: PAGE('613-blonde-wavy-hair-extensions') },
  curly_613: { caption: '613 blonde curly', image: IMG('7ff951c9b7c24ce7b6066e1b61a2df20~mv2.jpg'), url: PAGE('613-blonde-curly-hair-extensions') },
  grey_straight: { caption: 'Natural grey straight bundles (not dyed)', image: IMG('a159ec70de114970a821d00696c84ebf~mv2.jpg'), url: PAGE('natural-straight-grey-white-human-hair-bundles-100-human-hair') },
  grey_wavy: { caption: 'Natural grey wavy bundles (not dyed)', image: IMG('8bde4130989e4a1186d2fd5fb0e9de6f~mv2.jpg'), url: PAGE('natural-grey-white-human-hair-bundles') },
  grey_curly: { caption: 'Natural grey curly bundles (salt & pepper)', image: IMG('3263cdaa024043cca718514b1d66fcb9~mv2.jpg'), url: PAGE('salt-and-pepper-curly-human-hair-bundles') },
  honey: { caption: 'Honey blonde wavy', image: IMG('96f8efb56e114ed48b9a459260ff0a61~mv2.jpg'), url: PAGE('honey-blonde-wavy-hair-extensions') },
  jet_black: { caption: 'Jet black (dyed black) straight', image: IMG('e4bf989a53d3414bbbe05e78347eeb6e~mv2.jpg'), url: PAGE('jet-black-raw-straight-hair-extensions') },
  wig: { caption: '13x4 Swiss lace front wig, 180% density', image: IMG('100b6dfbdb47490091611f71f2b62f22~mv2.jpg'), url: PAGE('women-front-lace-human-hair-wigs-for-professionals') },
  closure: { caption: 'Swiss lace closure', image: IMG('9fdae92e39a043aca5abc1464af84c15~mv2.jpg'), url: PAGE('swiss-lace-wavy-hair-closures') },
  frontal: { caption: '13x6 Swiss lace frontal, pre-plucked', image: IMG('3f04d0772b5f47ddbce2ae7d0684584d~mv2.jpg'), url: PAGE('13x6-swiss-lace-frontal-human-hair') },
  clip_in: { caption: 'Clip-in set, 100 g', image: IMG('62cd91f3b57948258fb12d939c254488~mv2.jpg'), url: PAGE('wavy-clip-in-human-hair-extensions') },
  tape_in: { caption: 'Tape-in extensions, tipped in our factory', image: IMG('dd4dca24b9c043ec86d4c95b0196de31~mv2.jpg'), url: PAGE('humanhairbesttape-inextensions') },
  k_tip: { caption: 'K-tip (keratin) extensions', image: IMG('61b50a97fd0b4d8ba54c0d833e27da4a~mv2.jpg'), url: PAGE('wavy-k-tip-hair-extensions-100-remy-human-hair-natural-waves') },
  i_tip: { caption: 'I-tip extensions', image: IMG('9e66b1211aff4da39651d280f0569a58~mv2.jpg'), url: PAGE('straight-i-tip-hair-extensions') },
  bulk: { caption: 'Bulk / braiding hair', image: IMG('09623e1797d54f2791be2202e87eb4bd~mv2.jpg'), url: PAGE('wavy-bulk-hair-extensions') },
  ponytail: { caption: 'Wrap-around ponytail', image: IMG('49e2076c4c0047678e4e6dc4b215a7ca~mv2.jpg'), url: PAGE('natural-human-hair-wrap-around-ponytail') },
  topper: { caption: "Women's hair topper", image: IMG('e497eb14f8f4427baa03abe8cfa8bf0c~mv2.jpg'), url: PAGE('best-hair-toppers-for-thin-hair') },
}

export const PHOTO_KEYS = Object.keys(PRODUCT_PHOTOS)
