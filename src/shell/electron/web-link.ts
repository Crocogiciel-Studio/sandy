// Whether a link may go to the system browser. Agents write the links: file: or an app's own scheme could act on the host.
export function isWebLink(url: string): boolean {
  return URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol);
}
