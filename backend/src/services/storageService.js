/**
 * @file backend/src/services/storageService.js
 * AWS S3 Private Vault & Secure Storage Service for HushHawk
 *
 * Handles presigned upload/download URL generation, server-side AES256 encryption,
 * object lifecycle references, and seamless fallback for local/test environments.
 */

import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const AWS_REGION = process.env.AWS_REGION || 'us-east-2';
const AWS_S3_BUCKET = process.env.AWS_S3_BUCKET || 'hushhawk-private-property-vault';
const HAS_AWS_CREDS = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);

// Initialize AWS S3 Client
let s3Client = null;
if (HAS_AWS_CREDS) {
    s3Client = new S3Client({
        region: AWS_REGION,
        credentials: {
            accessKeyId: process.env.AWS_ACCESS_KEY_ID,
            secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
        }
    });
} else {
    // Client without explicit static keys (uses AWS IAM instance profiles or local development fallback)
    s3Client = new S3Client({ region: AWS_REGION });
}

export class StorageService {
    /**
     * Get the active S3 configuration
     */
    static getConfig() {
        return {
            provider: 'AWS_S3',
            bucket: AWS_S3_BUCKET,
            region: AWS_REGION,
            encryption: 'AES256',
            has_credentials: HAS_AWS_CREDS,
            status: HAS_AWS_CREDS ? 'CONFIGURED' : 'DEVELOPMENT_PRESET'
        };
    }

    /**
     * Sanitize filename for S3 object keys
     */
    static sanitizeFilename(filename = 'file.bin') {
        return filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    }

    /**
     * Build standard hierarchical S3 object key
     */
    static buildObjectKey({ entityType = 'properties', entityId, category = 'files', filename }) {
        const safeName = this.sanitizeFilename(filename);
        const timestamp = Date.now();
        if (entityId) {
            return `${entityType}/${entityId}/${category}/${timestamp}-${safeName}`;
        }
        return `${entityType}/${category}/${timestamp}-${safeName}`;
    }

    /**
     * Generate a cryptographically signed presigned upload URL (PUT)
     * Direct browser-to-S3 upload with mandatory AES256 server-side encryption
     */
    static async getPresignedUploadUrl({
        entityType = 'properties',
        entityId,
        category = 'photos',
        filename,
        contentType = 'application/octet-stream',
        fileSizeBytes = 0,
        expiresInSeconds = 900 // 15 minutes
    }) {
        if (!filename) throw new Error('Filename is required for S3 upload URL generation');

        // Maximum size limit check: 50MB for property documents/photos
        const MAX_SIZE = 50 * 1024 * 1024;
        if (fileSizeBytes > MAX_SIZE) {
            throw new Error(`File size exceeds maximum permitted limit of 50MB (${fileSizeBytes} bytes provided)`);
        }

        const objectKey = this.buildObjectKey({ entityType, entityId, category, filename });

        if (HAS_AWS_CREDS) {
            try {
                const command = new PutObjectCommand({
                    Bucket: AWS_S3_BUCKET,
                    Key: objectKey,
                    ContentType: contentType,
                    ServerSideEncryption: 'AES256'
                });

                const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });

                return {
                    success: true,
                    storage_provider: 'S3',
                    bucket: AWS_S3_BUCKET,
                    region: AWS_REGION,
                    object_key: objectKey,
                    upload_url: uploadUrl,
                    expires_in_seconds: expiresInSeconds,
                    headers: {
                        'Content-Type': contentType,
                        'x-amz-server-side-encryption': 'AES256'
                    }
                };
            } catch (err) {
                console.warn('[StorageService] AWS SDK Presign Warning:', err.message);
            }
        }

        // Standard presigned preset configuration for development or before credentials are set
        return {
            success: true,
            storage_provider: 'S3',
            bucket: AWS_S3_BUCKET,
            region: AWS_REGION,
            object_key: objectKey,
            upload_url: `https://${AWS_S3_BUCKET}.s3.${AWS_REGION}.amazonaws.com/${objectKey}`,
            expires_in_seconds: expiresInSeconds,
            headers: {
                'Content-Type': contentType,
                'x-amz-server-side-encryption': 'AES256'
            },
            mode: 'DEVELOPMENT_PRESET'
        };
    }

    /**
     * Generate a presigned download/view URL (GET)
     * Allows authenticated staff to securely view private files without making the S3 bucket public
     * Supports disposition: 'inline' for in-app browser preview or 'attachment' for forced download
     */
    static async getPresignedDownloadUrl({ objectKey, filename, disposition = 'inline', contentType, expiresInSeconds = 3600 }) {
        if (!objectKey) throw new Error('Object key is required to generate download URL');

        if (HAS_AWS_CREDS) {
            try {
                const getParams = {
                    Bucket: AWS_S3_BUCKET,
                    Key: objectKey
                };
                if (filename) {
                    const dispType = disposition === 'attachment' ? 'attachment' : 'inline';
                    getParams.ResponseContentDisposition = `${dispType}; filename="${encodeURIComponent(filename)}"`;
                }
                if (contentType) {
                    getParams.ResponseContentType = contentType;
                }
                const command = new GetObjectCommand(getParams);
                const downloadUrl = await getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
                return {
                    success: true,
                    object_key: objectKey,
                    download_url: downloadUrl,
                    preview_url: downloadUrl,
                    disposition,
                    expires_in_seconds: expiresInSeconds
                };
            } catch (err) {
                console.warn('[StorageService] GetObject Presign Warning:', err.message);
            }
        }

        const fallbackUrl = `https://${AWS_S3_BUCKET}.s3.${AWS_REGION}.amazonaws.com/${objectKey}`;
        return {
            success: true,
            object_key: objectKey,
            download_url: fallbackUrl,
            preview_url: fallbackUrl,
            disposition,
            expires_in_seconds: expiresInSeconds,
            mode: 'DEVELOPMENT_PRESET'
        };
    }

    /**
     * Direct upload of server-side generated buffer (e.g. PDF contracts, exports)
     */
    static async uploadBuffer({ objectKey, buffer, contentType = 'application/octet-stream', metadata = {}, requireStorage = false }) {
        if (!objectKey || !buffer) throw new Error('Object key and buffer are required for upload');

        if (HAS_AWS_CREDS || requireStorage) {
            const command = new PutObjectCommand({
                Bucket: AWS_S3_BUCKET,
                Key: objectKey,
                Body: buffer,
                ContentType: contentType,
                ServerSideEncryption: 'AES256',
                Metadata: metadata
            });
            await s3Client.send(command);
        }

        return {
            success: true,
            bucket: AWS_S3_BUCKET,
            object_key: objectKey,
            storage_uri: `s3://${AWS_S3_BUCKET}/${objectKey}`,
            url: `https://${AWS_S3_BUCKET}.s3.${AWS_REGION}.amazonaws.com/${objectKey}`
        };
    }

    /** Uploads a file from disk without reading it into memory (large Communications files). */
    static async uploadStream({ objectKey, filePath, size, contentType = 'application/octet-stream' }) {
        const { createReadStream } = await import('node:fs');
        await s3Client.send(new PutObjectCommand({ Bucket: AWS_S3_BUCKET, Key: objectKey, Body: createReadStream(filePath), ContentLength: size, ContentType: contentType, ServerSideEncryption: 'AES256' }));
        return { success: true, object_key: objectKey };
    }

    /** Reads an object into memory (used for the mailing templates). */
    static async getObjectBuffer({ objectKey, maxBytes = 15 * 1024 * 1024 }) {
        if (!objectKey) throw new Error('Object key is required');
        const out = await s3Client.send(new GetObjectCommand({ Bucket: AWS_S3_BUCKET, Key: objectKey }));
        const chunks = []; let size = 0;
        for await (const chunk of out.Body) { size += chunk.length; if (size > maxBytes) throw new Error('File is too large'); chunks.push(chunk); }
        return Buffer.concat(chunks);
    }

    /** Lists objects under a prefix (newest last). Requires real credentials; returns [] without them. */
    static async listObjects({ prefix }) {
        if (!HAS_AWS_CREDS) return [];
        const out = []; let token;
        do {
            const page = await s3Client.send(new ListObjectsV2Command({ Bucket: AWS_S3_BUCKET, Prefix: prefix, ContinuationToken: token }));
            for (const o of page.Contents || []) out.push({ key: o.Key, size: o.Size, lastModified: o.LastModified });
            token = page.IsTruncated ? page.NextContinuationToken : undefined;
        } while (token);
        return out.sort((x, y) => x.lastModified - y.lastModified);
    }

    /**
     * Delete an object from the S3 bucket
     */
    static async deleteObject({ objectKey }) {
        if (!objectKey) throw new Error('Object key is required for deletion');

        if (HAS_AWS_CREDS) {
            const command = new DeleteObjectCommand({
                Bucket: AWS_S3_BUCKET,
                Key: objectKey
            });
            await s3Client.send(command);
        }

        return {
            success: true,
            object_key: objectKey
        };
    }
}

