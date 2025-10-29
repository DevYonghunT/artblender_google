
export enum AppState {
  START,
  CAPTURE_INITIAL,
  SELECT_AREA,
  CAPTURE_COMPOSITE,
  FINAL,
}

export interface Point {
  x: number;
  y: number;
}
