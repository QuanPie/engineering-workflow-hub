# Files & Notifications

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `FILE-001` | HIGH | Use short-lived presigned upload URLs to object storage; validate max size, MIME allowlist, and magic bytes. |
| `FILE-002` | CRITICAL | Keep user-uploaded buckets private by default and serve downloads via short-lived signed URLs; offload media processing/scanning to jobs. |
| `FILE-003` | MEDIUM | Queue all email/SMS/push sends with retries, configure SPF/DKIM/DMARC, handle bounces/opt-outs, and escape template variables. |

## 1. File Uploads & Storage
- **Direct-to-object-storage**: issue short-lived presigned upload URLs (S3/R2) instead of proxying large files through app servers.
- **Validate strictly**: enforce max file size, allowlisted MIME types, and magic-byte/header checks (never trust filename extensions).
- **Private by default**: store user/private files in private buckets; serve via short-lived signed download URLs.
- **Offload processing**: resize images, transcode video, or scan for malware asynchronously in background jobs.

## 2. Notifications (Email, SMS, Push)
- **Queue all sends**: never block HTTP responses on SMTP/provider APIs; retry transient failures with backoff.
- **Deliverability & compliance**: configure SPF, DKIM, DMARC for email; handle bounces/complaints webhooks and honor unsubscribe/opt-out flags.
- **Template safety**: escape user-supplied variables in HTML email templates.

## Bad vs Good
```ts
// Bad: buffers entire upload in app memory and trusts extension
app.post('/upload', upload.single('file'), (req, res) => {
  fs.writeFileSync(`/uploads/${req.file.originalname}`, req.file.buffer);
});

// Good: issue scoped presigned URL with size/type constraints
const url = await s3.getSignedUrl('putObject', {
  Bucket: PRIVATE_BUCKET,
  Key: `uploads/${userId}/${randomUUID()}`,
  ContentType: validatedMime,
  Expires: 300,
});
```

## Audit Hints
- Grep for `multer`, `writeFileSync`, `originalname`, `nodemailer`, `sendgrid` inside synchronous route handlers.
- Check for missing file size limits or public-read ACLs on user uploads.
