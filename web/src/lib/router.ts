export function navigate(to: string) {
  location.hash = to;
}

export function projectHref(id: string) {
  return `#/project/${encodeURIComponent(id)}`;
}
