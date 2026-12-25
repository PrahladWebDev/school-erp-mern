import React, { useEffect, useState } from 'react';
import { Brand } from '../../components/common/AuthShell';
import PolicyLinks from '../../components/common/PolicyLinks';
import { publicAPI } from '../../api';

const UPDATED = '25 December 2026';

// Plain statements of what this software does. When a feature that touches
// personal data changes, change the text here and the date above.
const PAGES = {
  privacy: ['Privacy Policy', (who) => [
    ['Who is responsible', [
      `Each school decides which student, parent and staff details it keeps here, and why. ${who} runs the software and stores the details for the school.`,
      'Questions about a student\'s record go to the school first. For questions about this software, see the Contact page.'
    ]],
    ['What is stored', [
      'Students: name, date of birth, gender, class, photo, address, parent details, attendance, homework, marks, fees and leave. A school may also enter Aadhaar number, category, religion and blood group.',
      'Parents: name, mobile number, email if given, and occupation if given.',
      'Staff: name, contact details, attendance, leave and salary records.',
      'Admission forms: the details typed on the form.',
      'Logins: email or mobile number, an encrypted password that nobody can read, and the time and internet address of the last login. A record of changes made by users is kept for one year.'
    ]],
    ['What it is used for', [
      'Only to run the school: admissions, attendance, exams, fees, certificates, library, transport and messages between the school and families.',
      'Details are not sold. They are not used for advertising, and children are not shown advertisements.'
    ]],
    ['Who can see it', [
      'Each school\'s records are kept in a separate database. People see only what their role needs: parents see their own children, and office staff see only their own area.',
      'Teachers see only the last four digits of a student\'s Aadhaar number.',
      'Companies that help run the service handle some details: the server and file storage companies, the email company, and Razorpay when a school takes payments through it. Card and bank details are typed on Razorpay\'s own screen and never reach this software.',
      'Details may also be given to authorities when the law requires it.'
    ]],
    ['Parents and children', [
      'The school must have the parent\'s or guardian\'s permission where the law asks for it before entering a child\'s details.',
      'A parent can ask the school to show, correct or delete their child\'s details, or can withdraw permission. Some records must be kept by law, such as admission and fee records.'
    ]],
    ['How long it is kept', [
      'As long as the school uses this software and needs the record. After a school leaves, its data is returned or deleted when the school asks. Copies in backups are removed as old backups are deleted.'
    ]],
    ['Safety', [
      'The site uses an encrypted connection, passwords are stored in a form that cannot be read back, and repeated wrong passwords are blocked for some time. No system is perfectly safe. If a leak affects your details, the school will be told, and so will the authorities where the law requires it.'
    ]],
    ['This browser', [
      'The site saves your login and language choice in your browser so that you stay logged in. It does not use advertising or tracking cookies. Logging out removes the login.'
    ]]
  ]],
  terms: ['Terms of Use', (who) => [
    ['Agreement', [`These terms are between ${who} and the school that uses this software. By using it, the school, its staff, parents and students agree to follow them.`]],
    ['Logins', [
      'Use only the login the school gave you, and keep the password to yourself. Tell the school office at once if someone else may know it.',
      'The school decides who gets a login and removes the logins of people who leave.'
    ]],
    ['What the school is responsible for', [
      'The school makes sure that the details it enters are correct and that it is allowed to keep them, including permission from parents for children\'s details.',
      'The school checks its own marks, fees, receipts and certificates before using them.'
    ]],
    ['What is not allowed', ['Opening other people\'s records without permission, trying to break into the site, uploading harmful or illegal files, or copying the software.']],
    ['Plans and payment', [
      'New schools get a 30-day free trial. After that the school pays for a monthly or yearly plan. Prices are shown on the Subscription page.',
      'When a plan ends there are 7 more days to renew. After that the school\'s logins are locked until it renews. No data is deleted because of a late payment.'
    ]],
    ['School fees', ['School fees paid online go to the school\'s own account. The school sets the fees, and any question about a fee is between the parent and the school.']],
    ['Availability', ['We work to keep the site running, but it can stop for updates, internet problems or reasons outside our control. Schools should keep their own copies of important records.']],
    ['Limits', ['As far as the law allows, we are not responsible for losses caused by wrong details entered by users, shared passwords or services run by others, such as banks and internet companies.']],
    ['Law', ['The laws of India apply to these terms.']]
  ]],
  refunds: ['Refund and Cancellation Policy', () => [
    ['School fees paid by parents', [
      'The money goes straight to the school, not to us. The school decides on refunds under its own fee rules, so please contact the school office.',
      'If you paid twice, or the money left your account but the fee still shows as due, do not pay again. Give the school office the UTR number or payment ID. The school checks it and either updates the fee or returns the money.',
      'A refund goes back the way it was paid. Banks usually take 5 to 7 working days after the school sends it.'
    ]],
    ['Plans paid by schools', [
      'Every new school can try the software free for 30 days before paying.',
      'A school can stop at any time by not renewing. Its plan then runs until the date already paid for. Time already paid for is not refunded.',
      'If a school pays twice or pays a wrong amount by mistake, the extra amount is returned. Write to us with the UTR number. Once we confirm it, we send the money back within 7 working days.'
    ]],
    ['Delivery', ['This is an online service. Nothing is shipped. A plan starts when its payment is recorded.']]
  ]]
};

export default function PolicyPage({ page }) {
  const [about, setAbout] = useState({});
  useEffect(() => { publicAPI.getAbout().then(r => setAbout(r.data.data)).catch(() => {}); }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  const who = about.businessName || 'The provider of School ERP';
  const [title, body] = page === 'contact' ? ['Contact Us', null] : PAGES[page];
  const rows = [['Business', about.businessName], ['Email', about.contactEmail && <a href={`mailto:${about.contactEmail}`}>{about.contactEmail}</a>], ['Phone', about.contactPhone && <a href={`tel:${about.contactPhone}`}>{about.contactPhone}</a>], ['Address', about.address]].filter(([, v]) => v);
  return (
    <div className="policy">
      <header><Brand /><PolicyLinks /></header>
      <main>
        <h1>{title}</h1>
        {body ? <>
          <p className="policy-date">Last updated: {UPDATED}</p>
          {body(who).map(([h, list]) => <section key={h}><h2>{h}</h2>{list.map(t => <p key={t}>{t}</p>)}</section>)}
        </> : <>
          <p>Parents and students: for fees, marks, attendance or a forgotten password, please contact your school office first. They can solve it fastest.</p>
          {rows.length > 0 ? <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd translate="no">{v}</dd></div>)}</dl>
            : <p>The provider's contact details are not on this page yet. Please ask your school office.</p>}
          <p>You can also use these details for a complaint about personal data or privacy.</p>
        </>}
      </main>
    </div>
  );
}
