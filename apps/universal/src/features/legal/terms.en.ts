import type { LegalBlock } from './legal-text.ts';

/** Terms and Conditions, in the owner's words. `legal-text.ts` fills the `{{…}}` details. */
export const TERMS_EN: readonly LegalBlock[] = [
    {
        kind: 'text',
        text: 'Welcome to the {{name}} website. By accessing or using our website, you agree to comply with and be bound by the following terms and conditions. Please read these terms carefully before using our website.',
    },
    { kind: 'heading', text: '1. Acceptance of Terms' },
    {
        kind: 'text',
        text: 'By accessing and using this website, you acknowledge that you have read, understood, and agree to be bound by these terms and conditions. If you disagree with these terms, please do not use our website.',
    },
    { kind: 'heading', text: '2. Hyperlinking to our Content' },
    {
        kind: 'text',
        text: 'The following organisations may link to our website without prior written approval:',
    },
    {
        kind: 'list',
        items: [
            'Government agencies.',
            'Search engines.',
            'News organisations.',
            'Online directory distributors may link to our website in the same manner as they hyperlink to the Websites of other listed businesses and',
            'System-wide Accredited Businesses except soliciting non-profit organisations, charity shopping malls, and charity fundraising groups, which may not hyperlink to our Web site.',
        ],
    },
    {
        kind: 'text',
        text: 'These organisations may link to our home page, to publications, or other Website information so long as the link (a) is not in any way deceptive; (b) does not falsely imply sponsorship, endorsement, or approval of the linking party and its products and/or services; and (c) fits within the context of the linking party’s site.',
    },
    {
        kind: 'text',
        text: 'We may consider and approve other link requests from the following types of organisations:',
    },
    {
        kind: 'list',
        items: [
            'Commonly-known consumer and/or business information sources.',
            'Online directory distributors.',
            'Internet portals.',
            'Accounting, law, and consulting firms, and',
            'Educational institutions and trade associations.',
        ],
    },
    {
        kind: 'text',
        text: 'These organisations may link to our home page so long as the link (a) is not in any way deceptive; (b) does not falsely imply sponsorship, endorsement, or approval of the linking party and its products or services; and (c) fits within the context of the linking party’s site.',
    },
    {
        kind: 'text',
        text: 'If you are one of the organisations listed above and are interested in linking to our website, you must inform us by sending an e-mail to {{email}}. Please include your name, your organisation name, contact information, and the URL of your site, a list of any URLs from which you intend to link to our website, and a list of the URLs on our site to which you would like to link. Wait one week for a response.',
    },
    { kind: 'text', text: 'Approved organisations may hyperlink to our website as follows:' },
    {
        kind: 'list',
        items: [
            'By use of our corporate name or',
            'By use of any other description of our website being linked to that makes sense within the context and format of content on the linking party’s site.',
        ],
    },
    { kind: 'heading', text: '3. Intellectual Property' },
    {
        kind: 'text',
        text: 'All content on this website, including but not limited to text, graphics, logos, images, videos, and software, is the property of {{name}} and is protected by copyright, trademark, and other intellectual property laws. You may not reproduce, distribute, modify, or create derivative works from any content on this website without explicit written permission from {{name}}.',
    },
    { kind: 'heading', text: '4. Use of Website' },
    {
        kind: 'text',
        text: 'You may use this website for informational purposes and to engage with {{name}} services. You agree not to use this website for unlawful, harmful, or inappropriate purposes. You may not attempt to gain unauthorised access to any part of the website, interfere with its functionality, or engage in any activity that could disrupt or harm the website or its users.',
    },
    { kind: 'text', text: 'You must not:' },
    {
        kind: 'list',
        items: [
            'Republish material from {{website}}',
            'Sell, rent, or sub-license material from {{website}}',
            'Reproduce, duplicate, or copy material from {{website}}',
            'Redistribute content from {{website}}',
        ],
    },
    { kind: 'heading', text: '5. Accuracy of Information' },
    {
        kind: 'text',
        text: "While we strive to provide accurate and up-to-date information on our website, we do not guarantee the content's accuracy, completeness, or reliability. The content on this website is provided for general informational purposes only and should not be considered professional advice. {{name}} is not liable for any errors or omissions in the content.",
    },
    { kind: 'heading', text: '6. Links to Third-Party Websites' },
    {
        kind: 'text',
        text: "This website may contain links to third-party websites for your convenience. These links are provided for informational purposes and do not signify endorsement or responsibility for the content of those websites. {{name}} is not liable for any third-party websites' content, accuracy, or reliability.",
    },
    {
        kind: 'text',
        text: 'We strongly advise you to read the terms and conditions and privacy policies of any third-party websites or services you visit.',
    },
    { kind: 'heading', text: '7. Privacy & Cookies Policy' },
    {
        kind: 'text',
        text: 'Our Privacy & Cookies Policy also governs your website use, which outlines how we collect, use, and protect your personal information. By using our website, you consent to the practices outlined in the Privacy Policy.',
    },
    { kind: 'heading', text: '8. Limitation of Liability' },
    {
        kind: 'text',
        text: '{{name}} shall not be liable for any direct, indirect, incidental, special, or consequential damages arising out of or in any way connected with your use or inability to use the website, even if we have been advised of the possibility of such damages.',
    },
    { kind: 'heading', text: '9. Use and Disclosure of Information' },
    {
        kind: 'text',
        text: '{{name}} will use personally identifiable information you provide to us via online forms for the purpose of providing you with the service that you have requested. We do not share personally identifiable information with third parties.',
    },
    {
        kind: 'text',
        text: 'We will not sell, rent, trade, share, reveal, or disclose any of your personally identifiable information unless:',
    },
    {
        kind: 'list',
        items: [
            'You have specifically requested that we do so.',
            'We deem it necessary to provide you with the services you have requested.',
            'Personal data must be disclosed in response to lawful requests by public authorities.',
            'As might be required by law.',
            'When we believe in good faith that disclosure is necessary to protect our rights, protect your safety or the safety of others, investigate fraud, respond to a government request, or',
            'We have reason to suspect that unlawful activity has been, is being, or may be engaged in, and the use or disclosure of your personally identifiable information is a necessary part of our investigation or in reporting our concerns to relevant persons or authorities.',
        ],
    },
    {
        kind: 'text',
        text: 'We may provide your personal information to companies that provide services to help us with our business activities. These companies are authorised to use your personal information only as necessary to provide these services to us.',
    },
    {
        kind: 'text',
        text: 'We may use your contact information to send you information about our Services, to market to you, and to help prevent spam, fraud, or abuse. You may use your settings for email and mobile notifications to control the notifications you receive from us. You may also unsubscribe from a notification or newsletter by following the instructions contained within the notification or newsletter.',
    },
    { kind: 'heading', text: '10. Changes to Terms and Conditions' },
    {
        kind: 'text',
        text: '{{name}} reserves the right to modify, update, or revise these terms and conditions at any time without prior notice. Your continued website use after any such changes signifies your acceptance of the updated terms.',
    },
    { kind: 'heading', text: '11. Governing Law' },
    {
        kind: 'text',
        text: 'These terms and conditions are governed by and construed in accordance with the laws of the United Arab Emirates. Any disputes arising from or related to these terms and conditions or your use of the website shall be subject to the exclusive jurisdiction of the courts in Dubai, United Arab Emirates.',
    },
    {
        kind: 'text',
        text: 'By using the {{name}} website, you agree to abide by these terms and conditions. If you have any questions or concerns, please contact us at {{email}}.',
    },
];
