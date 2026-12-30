import type { LegalBlock } from './legal-text.ts';

/** Privacy & Cookies Policy, in the owner's words. `legal-text.ts` fills the `{{…}}` details. */
export const PRIVACY_EN: readonly LegalBlock[] = [
    {
        kind: 'text',
        text: 'This Privacy and Cookies Policy applies to information collected and processed via the {{name}} website and mobile application (together, the “Website”) and associated Website customer service channels. We take your privacy very seriously and, therefore, want you to know how your data is collected, used, shared and stored.',
    },
    {
        kind: 'text',
        text: 'By visiting the Website or supplying information through its associated customer service channels, you consent to the practices described in this Privacy and Cookies Policy and our Website Terms and Conditions. Please note that our Privacy & Cookies Policy is updated from time to time and that you will be bound by the most recent update of the policy appearing on our Website. Therefore, it is your responsibility to continue checking our Privacy and Cookies Policy for updates.',
    },
    { kind: 'heading', text: 'Information We May Collect' },
    {
        kind: 'text',
        text: 'We (and our authorised service providers) collect information supplied by you via the Website, other websites operated by us or any of our Website customer service channels, including, without limitation, on the phone, via email, or during Personal visits. We and such service providers also collect information when you visit our Website or other websites operated by us or from third parties authorised to share your information with us. This information may include:',
    },
    {
        kind: 'list',
        items: [
            'Contact and personal details such as: name, address, phone number, email address.',
            'Website statistical information such as: your location, the URL you use to access the Website, browser or device type/unique fingerprint, your computer’s IP address and domain type, which pages you visited, search terms you entered, items you clicked on',
            'Information from third parties.',
            'Information you supply to us via online or offline surveys, competitions or product registration.',
        ],
    },
    {
        kind: 'text',
        text: 'Where you provide the information of a third party to us, you are confirming that you have their consent to do so.',
    },
    { kind: 'heading', text: 'Cookies' },
    {
        kind: 'text',
        text: 'Our Website uses first-party cookies (very small files that are sent by us to your computer or other access device) and other similar technologies, which we can access when you visit our Website in the future. We may also use third-party cookies.',
    },
    { kind: 'text', text: 'There are five types of cookies:' },
    { kind: 'subheading', text: 'Website Functionality Cookies' },
    { kind: 'text', text: 'These cookies enable you to browse the Website and use our features.' },
    { kind: 'subheading', text: 'Website Analytics Cookies' },
    {
        kind: 'text',
        text: 'We use these cookies to measure and analyse how our customers use the Website. This allows us to continuously improve the user experience on the website.',
    },
    { kind: 'subheading', text: 'Customer Preference Cookies' },
    {
        kind: 'text',
        text: 'When browsing, the Website will remember your preferences (for example, your username, language or location). This makes your browsing experience simpler and more personal to you.',
    },
    { kind: 'subheading', text: 'Targeting or Advertising Cookies' },
    {
        kind: 'text',
        text: 'These cookies are used to deliver adverts relevant to you. In addition, they limit the number of times you see an advertisement, as well as helping us measure the effectiveness of our advertising campaigns. To personalise your experience, we are also using advanced technology without cookies to provide you with a safe and personal experience.',
    },
    { kind: 'subheading', text: 'Third-Party Service Provider Cookies' },
    {
        kind: 'text',
        text: 'We may work with third-party companies whom we authorise to place third-party cookies, web beacons, or similar technologies for storing information on the Website. These service providers help us to provide you with a better, faster, and safer experience. These service providers may use these technologies in the ways described above and, in addition, may help us and you to avoid fraud.',
    },
    {
        kind: 'strong',
        text: 'By using our Website, you agree that we and they can place these types of cookies on your device and access them whenever you visit the Website or other websites operated by us.',
    },
    {
        kind: 'text',
        text: 'If you want to delete any cookies that are already on your computer, please refer to the help and support area on your internet browser for instructions on how to locate the file or directory that stores cookies. Please note that by deleting our cookies or disabling future cookies, you may not be able to access certain areas or features of our Website.',
    },
    { kind: 'heading', text: 'How We Use Information' },
    {
        kind: 'text',
        text: 'We (and/or the entities or companies listed in the “Who may we share information with” section below) may use your information including for the following purposes:',
    },
    {
        kind: 'list',
        items: [
            'To assist you with your customer service queries or provide the information you have requested.',
            'To provide you with a personalised or improved user experience.',
            'For analytical or statistical purposes.',
            'For marketing purposes such as but not limited to communicating promotional information about us, our partners and our websites through newsletters and re-marketing ads. This is subject to whether you have opted out of receiving such communications.',
            'To improve our Website.',
            'To combine it with information we already hold lawfully through other sources.',
            'To protect our rights, safety or the safety of others including for fraud prevention.',
            'For any purpose required by law or regulation.',
        ],
    },
    { kind: 'heading', text: 'Who May We Share Information With' },
    { kind: 'text', text: 'We may share your information with any of the following:' },
    {
        kind: 'list',
        items: [
            'Our group companies.',
            'Carefully selected third parties with whom we have a relationship and who may contact you or utilise your data only for reasons pre-agreed with us, including marketing.',
            'Service providers who perform services on our behalf, such as payment processing, information technology, Website maintenance, surveys and market research, warehousing and logistics, couriers, advertising and marketing or any service required.',
            'Our professional services providers such as legal, audit, financial and insurance advisers.',
            'Any assignee, successor operator or prospective purchaser of the Website or of us.',
            'Any legal, regulatory, law enforcement, government or municipal bodies.',
        ],
    },
    { kind: 'heading', text: 'Contacting Us and Opting Out' },
    {
        kind: 'text',
        text: 'If you have any queries about this Privacy and Cookies Policy, you can contact us by emailing us at {{email}}.',
    },
    {
        kind: 'text',
        text: 'When you first register with us, you will receive marketing communications from us or our carefully selected third parties. Whenever you receive a marketing communication or newsletter from us (which may be by email, SMS, push notification, telephone or direct mail), you will be given an opportunity to unsubscribe. In addition, you can change your marketing preferences at any time by contacting us as described above.',
    },
    {
        kind: 'text',
        text: 'You may also request rectification of any incorrect data displayed in your online account by contacting us, or in some instances, you may be able to amend certain information directly online.',
    },
    { kind: 'heading', text: 'Protecting Your Data' },
    {
        kind: 'text',
        text: 'Information you provide to us via our Website is stored on secure servers. We have implemented various steps to safeguard the integrity of our information technology infrastructure, including by implementing authentication, monitoring, auditing, and encryption technology. Security measures have been integrated into the design, implementation, and day-to-day operations of the Website as part of our continuing commitment to the security of electronic content and the electronic transmission of information. Despite such efforts, the transmission of information via the Internet is generally not completely secure, and its security can never be guaranteed. Any data transmission via our Website is, therefore, carried out at your own risk.',
    },
    {
        kind: 'text',
        text: 'Your data may be transferred to and stored in or outside the United Arab Emirates, abiding by the laws of your region. In submitting your data to us and using our Website, you acknowledge that your data may be sent to countries with differing levels of laws in the field of personal data protection. We require all third parties to whom any personal data is disclosed to keep it secure, treat it as confidential and use it only for the agreed-upon purposes.',
    },
    { kind: 'heading', text: 'Third-Party Websites' },
    {
        kind: 'text',
        text: 'This Privacy and Cookies Policy does not apply to third-party websites to which the Website may link, and we are not responsible for the privacy and cookies practices of those websites or for any information you submit to those websites via the Website. Please be sure to read their privacy and cookies policies separately to ensure you are comfortable. If you are subject to the Terms and Conditions of the Facebook website (as applicable) save, we may combine your Facebook data with data collected through the Website.',
    },
    { kind: 'heading', text: 'Dubai Police e-Crime' },
    {
        kind: 'text',
        text: 'E-Crime is an electronic platform designed to address and investigate all forms of cybercrime in Dubai, providing the public with an easy, reliable system to submit complaints and report online crimes. The platform aims to maintain public security through protection against Internet-facilitated crimes, including online fraud, threats, blackmail, and hacking.',
    },
    {
        kind: 'text',
        text: 'A division of the General Department of Criminal Investigation in Dubai, the Cybercrime Investigation Department consists of five specialised units: the Forgery and Credit Cards Unit, the Fraud and Scams Unit, the Identity and Defamation Unit, the Information Security Unit, as well as the Information and Development Unit.',
    },
];
