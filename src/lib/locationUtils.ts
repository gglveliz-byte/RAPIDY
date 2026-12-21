import { reverseGeocode } from "./geocoding";

export async function getAddressFromCoords(lat: number, lng: number): Promise<string> {
  return reverseGeocode(lat, lng);
}
