export type Coord = [longitude: number, latitude: number]
export type LngLat = { getLng(): number; getLat(): number }

export interface AmapMarker {
  getPosition(): LngLat
}

export interface AmapMap {
  destroy(): void
  add(markers: AmapMarker | AmapMarker[]): void
  remove(markers: AmapMarker | AmapMarker[]): void
  on(event: 'moveend' | 'zoomend' | 'complete', callback: () => void): void
  off(event: 'moveend' | 'zoomend' | 'complete', callback: () => void): void
  setFitView(markers: AmapMarker[], immediately: boolean, padding: number[], maxZoom?: number): void
  setZoomAndCenter(zoom: number, center: Coord, immediately?: boolean): void
  getZoom(): number
  getCenter(): LngLat
  lngLatToContainer(position: Coord): { getX(): number; getY(): number }
}

export type AmapSdk = {
  Map: new (container: HTMLElement, options: {
    center: Coord; zoom: number; viewMode: '2D'; resizeEnable: boolean
  }) => AmapMap
  Marker: new (options: { position: Coord; content: HTMLElement; anchor: 'center' | 'bottom-center'; title?: string }) => AmapMarker
  plugin(names: string[], ready: () => void): void
  Geolocation: new (options: {
    convert: boolean; timeout: number; noIpLocate: number; showButton: boolean; showMarker: boolean
    showCircle: boolean; panToLocation: boolean; zoomToAccuracy: boolean; getCityWhenFail: boolean; needAddress: boolean
  }) => { getCurrentPosition(callback: (
    status: string,
    result: { position?: LngLat | { lng: number; lat: number } },
  ) => void): void }
}
