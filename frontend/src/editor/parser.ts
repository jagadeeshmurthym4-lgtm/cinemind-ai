import type { ScreenplayBlock, ScreenplayBlockType } from './types'

let sequence = 0

export function createBlock(
  type: ScreenplayBlockType = 'action',
  text = '',
): ScreenplayBlock {
  sequence += 1
  return { id: `block-${Date.now()}-${sequence}`, type, text }
}

export function screenplayTextToBlocks(text: string): ScreenplayBlock[] {
  if (!text.trim()) {
    return [createBlock('scene_heading', 'INT. LOCATION - DAY'), createBlock('action', '')]
  }
  return text.split(/\n+/).map((line) => {
    const trimmed = line.trim()
    let type: ScreenplayBlockType = 'action'
    if (/^(INT\.?|EXT\.?|INT\.?\s*\/\s*EXT\.?|I\/E\.)/i.test(trimmed)) type = 'scene_heading'
    else if (/^(CUT TO:|DISSOLVE TO:|FADE IN:|FADE OUT\.?|SMASH CUT TO:|MATCH CUT TO:)/i.test(trimmed)) type = 'transition'
    else if (/^[A-Z][A-Z0-9 .'_-]{1,42}$/.test(trimmed)) type = 'character'
    return createBlock(type, trimmed)
  })
}

export function blocksToScreenplayText(blocks: ScreenplayBlock[]): string {
  return blocks.map((block) => block.text.trim()).filter(Boolean).join('\n\n')
}

export function normalizeSceneNumbers(blocks: ScreenplayBlock[]): ScreenplayBlock[] {
  let scene = 0
  return blocks.map((block) => {
    if (block.type === 'scene_heading') {
      scene += 1
      return { ...block, sceneNumber: scene }
    }
    const { sceneNumber: _removed, ...rest } = block
    return rest
  })
}
