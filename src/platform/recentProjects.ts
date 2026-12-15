import { invoke } from "@tauri-apps/api/core";

/** Un arnés abierto o guardado hace poco, y si su archivo sigue estando. */
export interface RecentProject {
  path: string;
  exists: boolean;
}

/** Los últimos arneses (el más reciente primero), de settings.json. */
export function recentProjects(): Promise<RecentProject[]> {
  return invoke<RecentProject[]>("recent_projects");
}

/** La carpeta de un archivo, para distinguir dos arneses que se llaman igual. */
export function folderOf(path: string): string {
  const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return cut > 0 ? path.slice(0, cut) : "";
}
