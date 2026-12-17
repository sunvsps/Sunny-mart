/** Fired by usePhoneGate and by api() when the server answers phone_unverified; components/PhoneVerify listens. */
export const PHONE_REQUIRED_EVENT = 'sunnymart:phone-required';

// Remembered so a request made before the sheet is listening (a form asking as it mounts) is not lost.
let pending = false;

export const askForPhone = () => {
  pending = true;
  window.dispatchEvent(new Event(PHONE_REQUIRED_EVENT));
};

/** Called by the sheet as it opens: true when a request is waiting. */
export const takePendingPhoneRequest = () => {
  const was = pending;
  pending = false;
  return was;
};
