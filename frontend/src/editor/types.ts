export type ScreenplayBlockType =
  | 'scene_heading'
  | 'action'
  | 'character'
  | 'dialogue'
  | 'parenthetical'
  | 'transition'

export interface ScreenplayBlock {
  id: string
  type: ScreenplayBlockType
  text: string
  sceneNumber?: number
}

export interface ScreenplayDocument {
  id: number | null
  title: string
  genre: string
  tone: string
  blocks: ScreenplayBlock[]
}
