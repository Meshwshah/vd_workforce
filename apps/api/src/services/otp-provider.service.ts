import { Env } from "../types";

export interface SendOtpParams {
  phone: string;
  otp: string;
  requestId: string;
}

export interface SendOtpResult {
  success: boolean;
  provider: string;
  messageId?: string;
  error?: string;
}

export interface OtpDeliveryProvider {
  readonly name: string;
  sendOtp(params: SendOtpParams): Promise<SendOtpResult>;
}

/**
 * Mock / Test OTP Delivery Provider.
 * strictly restricted to non-production environments (test, dev, staging-mock).
 * Throws a fatal security exception if invoked in production.
 */
export class MockOtpDeliveryProvider implements OtpDeliveryProvider {
  readonly name = "MOCK_TEST_SMS_PROVIDER";

  // In-memory test store mapping normalized phone -> latest sent OTP
  // ONLY accessible via test harness in non-production environments.
  private static testOtpStore = new Map<string, { otp: string; timestamp: number }>();

  constructor(env?: Env) {
    if (env && (env.APP_ENV === "production" || env.ENVIRONMENT === "production")) {
      throw new Error(
        "FATAL SECURITY VIOLATION: MockOtpDeliveryProvider is strictly prohibited in production environments.",
      );
    }
  }

  async sendOtp(params: SendOtpParams): Promise<SendOtpResult> {
    // Record in test-only store for automated validation harness
    MockOtpDeliveryProvider.testOtpStore.set(params.phone, {
      otp: params.otp,
      timestamp: Date.now(),
    });

    console.log(`\n======================================================`);
    console.log(`📱 [SMS DISPATCH SIMULATOR] To: +91 ${params.phone}`);
    console.log(`🔑 DEMO OTP CODE: ${params.otp}`);
    console.log(`======================================================\n`);

    return {
      success: true,
      provider: this.name,
      messageId: `mock_sms_${params.requestId}`,
    };
  }

  /**
   * TEST-ONLY retrieval method.
   * Throws if executed in production.
   */
  static getLatestOtpForTesting(phone: string, env?: Env): string | null {
    if (env && (env.APP_ENV === "production" || env.ENVIRONMENT === "production")) {
      throw new Error(
        "FATAL SECURITY VIOLATION: getLatestOtpForTesting cannot be called in production.",
      );
    }
    return this.testOtpStore.get(phone)?.otp ?? null;
  }

  /**
   * TEST-ONLY reset method.
   */
  static clearForTesting(): void {
    this.testOtpStore.clear();
  }
}

/**
 * Production SMS Delivery Gateway Provider.
 * Integrates with enterprise SMS gateway / carrier API.
 */
export class ProductionSmsProvider implements OtpDeliveryProvider {
  readonly name = "ENTERPRISE_SMS_GATEWAY";
  private readonly gatewayUrl?: string;
  private readonly apiKey?: string;

  constructor(env: Env) {
    this.gatewayUrl = (env as any).SMS_GATEWAY_URL;
    this.apiKey = (env as any).SMS_API_KEY;
  }

  async sendOtp(params: SendOtpParams): Promise<SendOtpResult> {
    if (!this.gatewayUrl || !this.apiKey) {
      return {
        success: false,
        provider: this.name,
        error: "SMS carrier gateway is not configured in production environment secrets.",
      };
    }

    try {
      const response = await fetch(this.gatewayUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
          "X-Request-Id": params.requestId,
        },
        body: JSON.stringify({
          recipient: params.phone,
          template: "VD_WORKFORCE_OTP",
          otp: params.otp,
        }),
      });

      if (!response.ok) {
        return {
          success: false,
          provider: this.name,
          error: `SMS provider responded with status ${response.status}`,
        };
      }

      return {
        success: true,
        provider: this.name,
        messageId: `carrier_${params.requestId}`,
      };
    } catch (err: any) {
      return {
        success: false,
        provider: this.name,
        error: `Network failure connecting to SMS carrier: ${err.message}`,
      };
    }
  }
}

/**
 * Factory resolving the active OTP Delivery Provider based on environment configuration.
 */
export function getOtpDeliveryProvider(env: Env): OtpDeliveryProvider {
  const isProduction =
    env.APP_ENV === "production" || env.ENVIRONMENT === "production";

  if (isProduction) {
    return new ProductionSmsProvider(env);
  }

  // Non-production environments use MockOtpDeliveryProvider
  return new MockOtpDeliveryProvider(env);
}
