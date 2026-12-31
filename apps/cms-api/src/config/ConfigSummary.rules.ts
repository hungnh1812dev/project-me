import type { IAppConfig } from './AppConfig.setup';
import { REDACTED } from './Config.constants';

const UNSET = 'unset';

/** Secrets show only whether they are set, never their value. */
function secretState(value: string | undefined): string {
  return value === undefined ? UNSET : REDACTED;
}

/**
 * Loggable view of the config (D17). Every field is listed here by hand: a
 * new config field stays out of the log until someone adds it on purpose.
 */
export function summarizeConfig(config: IAppConfig): Record<string, unknown> {
  const { smtp } = config.mail;
  const { cloudinary, local, s3 } = config.media;
  const { backups } = config;

  return {
    env: config.env,
    http: {
      port: config.http.port,
      trustProxyHops: config.http.trustProxyHops,
      clientIpHeader: config.http.clientIpHeader,
    },
    cors: { allowedOrigins: config.cors.allowedOrigins },
    auth: {
      cookieOrigins: config.auth.cookieOrigins,
      jwtAccessKid: config.auth.jwtAccessKid,
      totp: {
        encKid: config.auth.totp.encKid,
        previousEncKid: config.auth.totp.previousEncKid,
        issuer: config.auth.totp.issuer,
      },
    },
    database: {
      host: config.database.host,
      port: config.database.port,
      database: config.database.database,
      user: config.database.user,
      password: REDACTED,
    },
    rateLimit: { limitOverrides: config.rateLimit.limitOverrides },
    mail: {
      provider: config.mail.provider,
      from: config.mail.from,
      smtp:
        smtp === undefined
          ? undefined
          : {
              host: smtp.host,
              port: smtp.port,
              secure: smtp.secure,
              user: smtp.auth?.user,
              password: secretState(smtp.auth?.password),
            },
    },
    media: {
      provider: config.media.provider,
      cloudinary:
        cloudinary === undefined
          ? undefined
          : {
              cloudName: cloudinary.cloudName,
              apiKey: secretState(cloudinary.apiKey),
              apiSecret: secretState(cloudinary.apiSecret),
              folder: cloudinary.folder,
            },
      local:
        local === undefined
          ? undefined
          : { directory: local.directory, publicUrl: local.publicUrl },
      s3:
        s3 === undefined
          ? undefined
          : {
              bucket: s3.bucket,
              region: s3.region,
              endpoint: s3.endpoint,
              publicUrl: s3.publicUrl,
              prefix: s3.prefix,
              accessKeyId: secretState(s3.accessKeyId),
              secretAccessKey: secretState(s3.secretAccessKey),
            },
    },
    backups:
      backups === undefined
        ? undefined
        : {
            endpoint: backups.endpoint,
            region: backups.region,
            bucket: backups.bucket,
            prefix: backups.prefix,
            accessKeyId: secretState(backups.accessKeyId),
            secretAccessKey: secretState(backups.secretAccessKey),
          },
    schemaSave: {
      isEnabled: config.schemaSave.isEnabled,
    },
    reviewer: {
      isFeatureEnabled: config.reviewer.isFeatureEnabled,
    },
    auditLog: {
      retentionDays: config.auditLog.retentionDays,
    },
    humanCheck: {
      expectedHostnames: [...config.humanCheck.expectedHostnames],
      isTestSecretAllowed: config.humanCheck.isTestSecretAllowed,
    },
    secrets: {
      jwtAccessSecret: secretState(config.secrets.jwtAccessSecret),
      otpPepper: secretState(config.secrets.otpPepper),
      totpEncKey: secretState(config.secrets.totpEncKey),
      totpEncPreviousKey: secretState(config.secrets.totpEncPreviousKey),
      turnstileSecretKey: secretState(config.secrets.turnstileSecretKey),
      ownerSetupToken: secretState(config.secrets.ownerSetupToken),
      webBffProofSecret: secretState(config.secrets.webBffProofSecret),
    },
  };
}
