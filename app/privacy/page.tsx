import type { Metadata } from "next";
import Link from "next/link";

import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `Privacy Policy for ${siteConfig.name}. Learn how we collect, use, protect, and handle your personal information and data.`,
};

type PrivacySection = {
  title: string;
  content: string[];
};

const effectiveDate = "April 9, 2026";
const supportEmail = siteConfig.supportEmail;

const privacySections: PrivacySection[] = [
  {
    title: "1. Introduction",
    content: [
      `${siteConfig.name} ("we", "our", "us") is committed to protecting your privacy. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you use our website and services (collectively, the "Service").`,
      `By using the Service, you consent to the data practices described in this policy. If you do not agree with our policies, please do not use the Service.`,
    ],
  },
  {
    title: "2. Information We Collect",
    content: [
      `Account Information: When you create an account, we collect your email address, name (if provided), and authentication credentials. If you sign in via third-party providers (Google, GitHub), we receive basic profile information from those services.`,
      `Usage Data: We automatically collect information about how you interact with the Service, including pages visited, features used, generation prompts, project activity, timestamps, device/browser information, and product analytics/session replay telemetry used to understand feature adoption and diagnose usability issues.`,
      `Generated Content: We process and temporarily store prompts you submit and the AI-generated outputs (code, content) to provide the Service. Published projects are stored to enable sharing and marketplace features.`,
      `Payment Information: When you subscribe to a paid plan, payment processing is handled by Razorpay. We do not store your full credit card number, CVV, or banking details. We receive transaction confirmations and subscription status from Razorpay.`,
      `Communications: If you contact us via email or support channels, we collect the content of those communications to respond to your inquiries.`,
    ],
  },
  {
    title: "3. How We Use Your Information",
    content: [
      `Providing the Service: We use your information to operate the Service, process your requests, generate AI outputs, manage your account, and deliver the features you use.`,
      `Improving the Service: We analyze usage patterns to improve performance, fix bugs, develop new features, and enhance user experience. This may include aggregated, anonymized analytics.`,
      `Billing & Transactions: We use payment-related information to process subscriptions, handle billing inquiries, and prevent fraud.`,
      `Communications: We may send you service-related emails (account verification, password resets, billing notifications, important updates). We do not send marketing emails without your consent.`,
      `Legal Compliance & Safety: We may use information to comply with legal obligations, enforce our Terms of Service, protect our rights, and ensure the safety and security of our users and Service.`,
    ],
  },
  {
    title: "4. AI Processing & Data Handling",
    content: [
      `When you use our AI-powered generation features, your prompts and relevant project context are sent to AI model providers (currently Google's Gemini) to generate outputs.`,
      `We use managed API access to AI providers. Your prompts are processed to fulfill your requests and are not used to train AI models unless explicitly stated by the underlying provider's policies.`,
      `Generated outputs are associated with your account to enable workspace features, project history, and publishing. You can delete projects from your workspace at any time.`,
      `We implement reasonable measures to secure data transmission to AI providers, but we cannot guarantee absolute security of data in transit or at rest.`,
    ],
  },
  {
    title: "5. Information Sharing & Disclosure",
    content: [
      `We do not sell your personal information. We share information only in the following circumstances:`,
      `Service Providers: We work with third-party providers who help us operate the Service (hosting, analytics, payment processing, AI model providers). These providers have access to information only as necessary to perform their functions and are obligated to protect it.`,
      `Published Content: When you publish a project or template to the marketplace, that content becomes publicly visible. Your creator profile name/ID may be displayed with your published content.`,
      `Legal Requirements: We may disclose information if required by law, legal process, or government request, or to protect the rights, property, or safety of ${siteConfig.name}, our users, or others.`,
      `Business Transfers: In the event of a merger, acquisition, or sale of assets, user information may be transferred as part of the transaction. We will notify users of any such change.`,
    ],
  },
  {
    title: "6. Third-Party Services",
    content: [
      `The Service integrates with third-party services that have their own privacy policies:`,
      `Hosting & Performance Tooling: We use Vercel to host and deploy the Service, and we use Vercel Analytics and Vercel Speed Insights to measure page views, route usage, and site performance.`,
      `Product Analytics & Session Replay: We use PostHog to understand feature usage, navigation patterns, and session replays so we can improve product experience and troubleshoot issues.`,
      `Authentication: Google OAuth, GitHub OAuth - used for sign-in. Subject to Google's and GitHub's privacy policies.`,
      `AI Providers: Google Gemini (Vertex AI) - processes generation requests. Subject to Google Cloud's data processing terms.`,
      `Payment Processing: Razorpay - handles subscription billing. Subject to Razorpay's privacy policy.`,
      `Hosting & Infrastructure: Supabase, Google Cloud - provide database and server infrastructure. Subject to their respective privacy policies.`,
      `We encourage you to review the privacy policies of these third-party services.`,
    ],
  },
  {
    title: "7. Cookies & Tracking Technologies",
    content: [
      `We use cookies and similar technologies to maintain your session, remember preferences, and understand how you use the Service.`,
      `Essential Cookies: Required for the Service to function (authentication, session management). These cannot be disabled.`,
      `Performance Monitoring: Vercel Analytics and Vercel Speed Insights may collect privacy-conscious telemetry about visits, navigation behavior, browser/device metadata, and Core Web Vitals so we can improve reliability and performance.`,
      `Product Analytics & Replay: PostHog may collect event data, interaction metadata, and session replay data to help us understand how the Service is used and investigate product issues. We configure this tooling for product improvement and debugging, not advertising.`,
      `Analytics: We may use anonymized or pseudonymous analytics to understand usage patterns. We do not use third-party advertising trackers.`,
      `You can control cookies through your browser settings. Disabling cookies may affect Service functionality.`,
    ],
  },
  {
    title: "8. Data Retention",
    content: [
      `We retain your account information for as long as your account is active or as needed to provide the Service.`,
      `Project data is retained until you delete it or close your account. Published marketplace content may be retained to maintain marketplace integrity even after account deletion.`,
      `Usage logs and analytics data are typically retained for up to 24 months, after which they are deleted or anonymized.`,
      `We may retain certain information as required by law or for legitimate business purposes (fraud prevention, legal compliance).`,
    ],
  },
  {
    title: "9. Data Security",
    content: [
      `We implement industry-standard security measures to protect your information, including encryption in transit (HTTPS/TLS), secure authentication, and access controls.`,
      `However, no method of transmission over the Internet or electronic storage is 100% secure. We cannot guarantee absolute security and are not responsible for unauthorized access resulting from factors beyond our reasonable control.`,
      `You are responsible for maintaining the security of your account credentials. Use a strong password and do not share your login information.`,
    ],
  },
  {
    title: "10. Your Rights & Choices",
    content: [
      `Access & Portability: You can access your account information and download your project data through the Service's export features.`,
      `Correction: You can update your account information through your profile settings.`,
      `Deletion: You can delete individual projects from your workspace. To delete your entire account and associated data, contact us at ${supportEmail}.`,
      `Opt-Out: You can unsubscribe from non-essential emails using the unsubscribe link in those emails.`,
      `Depending on your jurisdiction, you may have additional rights under laws like GDPR (EU) or CCPA (California). Contact us to exercise these rights.`,
    ],
  },
  {
    title: "11. International Data Transfers",
    content: [
      `The Service is operated from India and uses infrastructure providers located globally. Your information may be transferred to and processed in countries other than your own.`,
      `By using the Service, you consent to the transfer of your information to countries that may have different data protection laws than your jurisdiction.`,
      `We take steps to ensure that your information receives adequate protection in accordance with this Privacy Policy regardless of where it is processed.`,
    ],
  },
  {
    title: "12. Children's Privacy",
    content: [
      `The Service is not intended for children under 13 years of age (or the applicable age of digital consent in your jurisdiction). We do not knowingly collect personal information from children.`,
      `If we learn that we have collected personal information from a child without parental consent, we will take steps to delete that information promptly.`,
      `If you believe a child has provided us with personal information, please contact us at ${supportEmail}.`,
    ],
  },
  {
    title: "13. Changes to This Policy",
    content: [
      `We may update this Privacy Policy from time to time. We will notify you of material changes by posting the updated policy on the Service and updating the "Effective Date."`,
      `We encourage you to review this Privacy Policy periodically. Your continued use of the Service after changes become effective constitutes acceptance of the revised policy.`,
    ],
  },
  {
    title: "14. Contact Us",
    content: [
      `If you have questions, concerns, or requests regarding this Privacy Policy or our data practices, please contact us at:`,
      `Email: ${supportEmail}`,
      `We will respond to your inquiries within a reasonable timeframe.`,
    ],
  },
];

export default function PrivacyPage() {
  return (
    <section className="relative isolate overflow-hidden">
      {/* Ambient background */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-44 right-[12%] h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute left-[-12rem] top-28 h-[30rem] w-[30rem] rounded-full bg-foreground/[0.04] blur-3xl" />
      </div>

      <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-8 sm:px-6 lg:px-8 lg:pb-24 lg:pt-14">
        {/* Header */}
        <header className="mb-12">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
            Legal
          </p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Privacy Policy
          </h1>
          <p className="mt-4 text-sm text-muted-foreground">
            Effective Date: {effectiveDate}
          </p>
          <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground">
            Your privacy matters to us. This policy explains what data we collect, 
            how we use it, and your rights regarding your information.
          </p>
        </header>

        {/* Quick summary */}
        <div className="mb-10 rounded-2xl border border-primary/20 bg-primary/5 p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
            Privacy at a Glance
          </h2>
          <ul className="mt-4 grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
            <li className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>We don&apos;t sell your personal data</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>Payments handled securely by Razorpay</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>Your prompts aren&apos;t used to train AI models</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>You can delete your data anytime</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>No third-party advertising trackers</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>Industry-standard security practices</span>
            </li>
          </ul>
        </div>

        {/* Privacy sections */}
        <div className="space-y-8">
          {privacySections.map((section) => (
            <article
              key={section.title}
              className="rounded-2xl border border-border/80 bg-card/70 p-6 shadow-sm"
            >
              <h2 className="text-lg font-semibold text-foreground">
                {section.title}
              </h2>
              <div className="mt-4 space-y-3">
                {section.content.map((paragraph, idx) => (
                  <p
                    key={idx}
                    className="text-sm leading-6 text-muted-foreground"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </article>
          ))}
        </div>

        {/* Footer links */}
        <div className="mt-12 rounded-2xl border border-border/80 bg-background/80 p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <p className="text-sm font-semibold text-foreground">
              Questions about your privacy?
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              We&apos;re transparent about our practices. Reach out if anything is unclear.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 sm:mt-0">
            <Link
              href={`mailto:${supportEmail}`}
              className="inline-flex h-10 items-center justify-center rounded-full border border-border px-5 text-sm font-semibold text-foreground transition hover:border-primary/50 hover:text-primary active:scale-[0.98]"
            >
              Contact us
            </Link>
            <Link
              href="/terms"
              className="inline-flex h-10 items-center justify-center rounded-full bg-foreground px-5 text-sm font-semibold text-background transition hover:opacity-90 active:scale-[0.98]"
            >
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
