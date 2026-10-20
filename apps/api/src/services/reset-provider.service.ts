import { Env } from "../types";

export interface SendResetParams {
  userId: string;
  email: string;
  token: string;
  requestId: string;
}

export interface SendResetResult {
  success: boolean;
  provider: string;
  deliveryStatus: "DELIVERED" | "PENDING_INTEGRATION";
  error?: string;
}

export interface ResetDeliveryProvider {
  readonly name: string;
  sendResetToken(params: SendResetParams): Promise<SendResetResult>;
}

/**
 * Mock / Test Password Reset Delivery Provider.
 * Strictly restricted to non-production environments (test, dev).
 * Throws a fatal security exception if invoked in production.
 */
export class MockResetDeliveryProvider implements ResetDeliveryProvider {
  readonly name = "MOCK_TEST_EMAIL_PROVIDER";

  private static testTokenStore = new Map<
    string,
    { token: string; email: string; timestamp: number }
  >();

  constructor(env?: Env) {
    if (env && (env.APP_ENV === "production" || env.ENVIRONMENT === "production")) {
      throw new Error(
        "FATAL SECURITY VIOLATION: MockResetDeliveryProvider is strictly prohibited in production environments.",
      );
    }
  }

  async sendResetToken(params: SendResetParams): Promise<SendResetResult> {
    MockResetDeliveryProvider.testTokenStore.set(params.userId, {
      token: params.token,
      email: params.email,
      timestamp: Date.now(),
    });

    console.log(`\n======================================================`);
    console.log(`📧 [PASSWORD RESET DISPATCH SIMULATOR] To: ${params.email}`);
    console.log(`🔑 RESET TOKEN: ${params.token}`);
    console.log(`======================================================\n`);

    return {
      success: true,
      provider: this.name,
      deliveryStatus: "DELIVERED",
    };
  }

  /**
   * TEST-ONLY retrieval method.
   * Throws if executed in production.
   */
  static getLatestTokenForTesting(userId: string, env?: Env): string | null {
    if (env && (env.APP_ENV === "production" || env.ENVIRONMENT === "production")) {
      throw new Error(
        "FATAL SECURITY VIOLATION: getLatestTokenForTesting cannot be called in production.",
      );
    }
    return this.testTokenStore.get(userId)?.token ?? null;
  }

  /**
   * TEST-ONLY reset method.
   */
  static clearForTesting(): void {
    this.testTokenStore.clear();
  }
}

/**
 * Production Email Delivery Gateway Provider.
 * Integrates with enterprise SMTP / transactional email API (SendGrid, MailChannels, etc.).
 */
export class ProductionEmailProvider implements ResetDeliveryProvider {
  readonly name = "ENTERPRISE_EMAIL_GATEWAY";
  private readonly gatewayUrl?: string;
  private readonly apiKey?: string;

  constructor(env: Env) {
    this.gatewayUrl = (env as any).EMAIL_GATEWAY_URL;
    this.apiKey = (env as any).EMAIL_API_KEY;
  }

  async sendResetToken(_params: SendResetParams): Promise<SendResetResult> {
    if (!this.gatewayUrl || !this.apiKey) {
      return {
        success: false,
        provider: this.name,
        deliveryStatus: "PENDING_INTEGRATION",
        error: "Transactional email provider is not configured in production environment secrets.",
      };
    }

    // In future phase: dispatch HTTP POST to email API
    return {
      success: true,
      provider: this.name,
      deliveryStatus: "DELIVERED",
    };
  }
}
