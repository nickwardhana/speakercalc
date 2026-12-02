/**
 * Which front-view drawing to show for a speaker model. The drawings are
 * simple outlines of the real cabinets (drawn by us, not manufacturer
 * photos). They are for recognising a model only and never change a level.
 */

export type DrawingKind = 'horn-over-woofer-wide' | 'coaxial' | 'horn-over-woofer-square' | 'generic'

const KIND_BY_MODEL_ID: Record<string, DrawingKind> = {
  'jbl-srx812': 'horn-over-woofer-wide',
  'martin-audio-cdd12': 'coaxial',
  'qsc-ad-s12': 'horn-over-woofer-square',
}

/** The drawing for a model id. Imported or unknown models get the generic box. */
export function drawingKind(modelId: string): DrawingKind {
  return Object.hasOwn(KIND_BY_MODEL_ID, modelId) ? KIND_BY_MODEL_ID[modelId] : 'generic'
}
