import { auth as googleAuth, drive, type drive_v3 } from 'googleapis/build/src/apis/drive/index.js';
import { getEnv } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  webViewLink: string;
}

interface ServiceAccountCreds {
  client_email: string;
  private_key: string;
}

let cachedCreds: ServiceAccountCreds | null = null;
let cachedDrive: drive_v3.Drive | null = null;

function loadServiceAccountCreds(): ServiceAccountCreds {
  if (cachedCreds) return cachedCreds;
  const env = getEnv();
  if (!env.GOOGLE_SERVICE_ACCOUNT_B64) {
    throw new AppError(
      500,
      'MISSING_GOOGLE_CREDENTIALS',
      'GOOGLE_SERVICE_ACCOUNT_B64 is not configured',
    );
  }
  try {
    const decoded = Buffer.from(env.GOOGLE_SERVICE_ACCOUNT_B64, 'base64').toString('utf8');
    const parsed = JSON.parse(decoded) as Partial<ServiceAccountCreds>;
    if (!parsed.client_email || !parsed.private_key) {
      throw new Error('Missing client_email or private_key');
    }
    cachedCreds = {
      client_email: parsed.client_email,
      private_key: parsed.private_key,
    };
    return cachedCreds;
  } catch (err) {
    throw new AppError(
      500,
      'INVALID_GOOGLE_CREDENTIALS',
      `Failed to decode GOOGLE_SERVICE_ACCOUNT_B64: ${err instanceof Error ? err.message : 'invalid JSON'}`,
    );
  }
}

export function getServiceAccountEmail(): string {
  return loadServiceAccountCreds().client_email;
}

function getDriveClient(): drive_v3.Drive {
  if (cachedDrive) return cachedDrive;
  const creds = loadServiceAccountCreds();
  const auth = new googleAuth.JWT({
    email: creds.client_email,
    key: creds.private_key,
    scopes: ['https://www.googleapis.com/auth/drive.readonly'],
  });
  cachedDrive = drive({ version: 'v3', auth });
  return cachedDrive;
}

export const SUPPORTED_MIME_TYPES = new Set([
  'application/vnd.google-apps.document',
  'application/pdf',
]);

export async function verifyFolderAccess(folderId: string): Promise<{ name: string }> {
  const drive = getDriveClient();
  const email = getServiceAccountEmail();
  try {
    const res = await drive.files.get({
      fileId: folderId,
      fields: 'id, name, mimeType',
      supportsAllDrives: true,
    });
    if (res.data.mimeType !== 'application/vnd.google-apps.folder') {
      throw new AppError(
        422,
        'DRIVE_NOT_A_FOLDER',
        `Drive ID "${folderId}" is not a folder. Share a Google Drive folder with ${email}.`,
      );
    }
    return { name: res.data.name ?? folderId };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      422,
      'DRIVE_FOLDER_INACCESSIBLE',
      `Cannot access Drive folder "${folderId}". Please share the folder with Viewer access to ${email}.`,
    );
  }
}

export async function listSupportedFiles(folderId: string): Promise<DriveFileMeta[]> {
  const drive = getDriveClient();
  const results: DriveFileMeta[] = [];
  let pageToken: string | undefined;

  do {
    const res = await drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, webViewLink)',
      pageSize: 100,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });

    for (const file of res.data.files ?? []) {
      if (
        file.id &&
        file.name &&
        file.mimeType &&
        SUPPORTED_MIME_TYPES.has(file.mimeType)
      ) {
        results.push({
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          modifiedTime: file.modifiedTime ?? new Date().toISOString(),
          webViewLink:
            file.webViewLink ?? `https://drive.google.com/file/d/${file.id}/view`,
        });
      }
    }

    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  return results;
}

export async function exportGoogleDocText(fileId: string): Promise<string> {
  const drive = getDriveClient();
  const res = await drive.files.export(
    { fileId, mimeType: 'text/plain' },
    { responseType: 'text' },
  );
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

export async function downloadFileBuffer(fileId: string): Promise<Buffer> {
  const drive = getDriveClient();
  const res = await drive.files.get(
    { fileId, alt: 'media', supportsAllDrives: true },
    { responseType: 'arraybuffer' },
  );
  return Buffer.from(res.data as ArrayBuffer);
}
