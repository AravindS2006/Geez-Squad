import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicPage } from '@/components/landing/public-page';
import { ArrowLeft } from 'lucide-react';
export const metadata: Metadata = { title: 'Privacy' };
export default function PrivacyPage() {
  return (
    <PublicPage>
      <main id="main" className="privacy-page">
        <span className="eyebrow">YOUR MOVEMENT. YOUR CHOICE.</span>
        <h1>A clear view of camera privacy.</h1>
        <p>
          This guide explains the current Geez Squad implementation. The studio operator must
          provide their legal privacy policy, contact information, and service terms before
          accepting real customers.
        </p>
        <h2>Free trial requests</h2>
        <p>
          When you send the trial form, the studio saves your name, mobile number, preferred
          training format and goal in its enquiry list. Studio administrators use these details to
          follow up about your trial. Sending a request does not create a member account.
        </p>
        <h2>Coach counting assistant</h2>
        <p>
          During a live session, a counting assistant on your device helps your coach count your
          reps and hold time. It runs on your device: camera frames are not uploaded for analysis
          and are not recorded. It estimates body landmarks and compares limited geometry rules. Its
          counts go to your coach, who checks them against the video and corrects any that are
          wrong; corrections keep the original count, who changed it and why. Browser camera
          permission is requested only when you turn the camera on.
        </p>
        <h2>Joining a live coaching session</h2>
        <p>
          After you consent and join, LiveKit carries your camera and microphone streams to enrolled
          participants in that session: your coach and, in a small squad session, the other
          trainees. They can see and hear your enabled devices. You can mute, switch off your
          camera, or leave the video room. The app does not record sessions.
        </p>
        <h2>Movement summaries</h2>
        <p>
          While you are enrolled and connected to a live class, limited summaries may be saved: rep
          counts, estimated form score, tracking confidence, exercise, phase, and feedback. Your
          coach and you can view your summaries. Other trainees cannot access your individual
          analytics through the app’s APIs. Scores are heuristic estimates, not proof of safe or
          perfect form.
        </p>
        <p>
          Completed or interrupted sets can retain observed training and hold time, range, tempo,
          rep quality, tracking coverage, rejected cycles, targets, and exercise rule version.
          Signed-in practice saves these summaries only when you enable saved history; they then
          become available to your coach. Failed saves are queued on this device for retry within 30
          days. Raw camera frames and body landmarks are not stored with your history.
        </p>
        <h2>Coaching plans and check-ins</h2>
        <p>
          Your coach can assign workout plans and keep private coaching notes. Trainees may choose
          to share energy, soreness, workout effort, sleep, bodyweight, and a short note. These are
          self-reported values. Your check-ins are available to you and your coach; private coach
          notes are visible only to the coach.
        </p>
        <h2>Session feedback</h2>
        <p>
          Feedback is linked to your account to enforce one submission per completed session. You
          can edit for 24 hours or until your coach replies, whichever comes first. Studio admins
          may see and export your identity and comments to follow up on concerns. A local English
          sentiment estimate helps flag comments for human review.
        </p>
        <p>
          If you choose anonymous feedback, your rated coach, including a coach with admin access,
          receives ratings, tags and recommendation in batches from at least three clients. Your
          name, comments, session and submission time are withheld from that coach. Only the rated
          coach can send a response. Your anonymity choice cannot be changed after submission.
        </p>
        <h2>Nutrition sharing</h2>
        <p>
          Nutrition journals contain food, water, optional member-entered nutrition values,
          preferences, and agreed targets. They are private by default. Sharing lets your current
          assigned coach and authorized studio admins view them and update targets. You can turn
          sharing off at any time, edit or delete entries, and download them in your account export.
          New coach access is checked on each request. No automatic meal analysis or medical diet
          prescription is performed.
        </p>
        <h2>Installing the app</h2>
        <p>
          You can install Geez Squad to your home screen on supported browsers. The service worker
          caches only a public offline screen and app icons. Account pages, journal entries, APIs,
          live media, and camera frames are not cached by the service worker. Internet access is
          required for sign-in and live classes. Existing confirmed workout save queues remain on
          this device until retried or cleared.
        </p>
        <h2>Messages and coach feedback</h2>
        <p>
          Session messages are shared with the group. Cues addressed to one trainee are private to
          that trainee and the coach. Avoid posting medical information or other sensitive
          information in group messages.
        </p>
        <h2>Visits to the public website</h2>
        <p>
          The home page and the coach directory count visits anonymously so the studio can see how
          many people visit, where they come from, which videos they watch and whether they get in
          touch. No cookies are set and nothing is stored on your device. Your IP address is never
          saved: a visit is counted under an anonymous key that changes every day, so you cannot be
          followed from one day to the next. If your browser sends Do Not Track or Global Privacy
          Control, your visit is not counted. These anonymous counts are kept for 13 months.
        </p>
        <h2>Retention and your data</h2>
        <p>
          The included retention job removes latest camera summaries after 7 days and session
          messages after 90 days. Audit records (account and studio IDs with the action taken, such
          as a booking change) are removed after about 13 months unless the operator keeps them
          longer. Aggregated workout history remains until you delete your account or the studio
          operator sets a shorter retention policy. Saved set history, assignments, and check-ins
          follow this same policy. You can download your own profile and workout history in
          Settings, and delete your account there after confirming your password. Deletion erases
          your sign-in, workouts, check-ins, nutrition journal and class history; the studio keeps
          its own membership, attendance and payment records, unlinked from your account. Studio
          owners must contact the operator, because closing a studio affects its members and
          financial records.
        </p>
        <h2>Camera limitations and wellbeing</h2>
        <ul>
          <li>Use the instructed camera angle and keep the required joints visible.</li>
          <li>
            Keep only one person in view. This tracker follows one body and cannot reliably detect
            or reject additional people. Low visibility can interrupt scoring.
          </li>
          <li>Camera geometry cannot measure pain, joint loading, or diagnose injuries.</li>
          <li>
            Stop if you feel pain, dizziness, or discomfort; discuss suitable exercise with a
            qualified professional.
          </li>
        </ul>
        <h2>Security and providers</h2>
        <p>
          Production uses HTTPS, authenticated session access, and transport-encrypted live media.
          This implementation does not claim end-to-end encryption. PostgreSQL stores account and
          studio records. Stripe, if enabled, handles payment information directly. The operator
          must configure the selected vendors and publish the applicable privacy terms.
        </p>
        <Link href="/" className="text-link">
          <ArrowLeft size={16} /> Back to Geez Squad
        </Link>
      </main>
    </PublicPage>
  );
}
