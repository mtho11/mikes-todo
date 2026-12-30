// Parts of the File System Access API (Chrome, Edge) that TypeScript's DOM types leave out.
interface FilePermission {
  mode?: 'read' | 'readwrite';
}

interface FileSystemHandle {
  queryPermission(permission?: FilePermission): Promise<PermissionState>;
  requestPermission(permission?: FilePermission): Promise<PermissionState>;
}

interface FilePickerOptions {
  id?: string;
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
}

interface Window {
  showSaveFilePicker(options?: FilePickerOptions): Promise<FileSystemFileHandle>;
  showOpenFilePicker(options?: FilePickerOptions): Promise<FileSystemFileHandle[]>;
}
