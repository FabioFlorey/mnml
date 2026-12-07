# Release gates

This is a current verification checklist, not a feature roadmap or a
publication approval. A passed host or static check does not imply a
passed device check.

- Run the mandatory [documentation gate](CODE%20DOCUMENTATION.md) and
  review changed contracts in all languages, including native C/C++.
  New/changed undocumented declarations and added debt exemptions fail
  acceptance. Historical debt must be reported, not represented as full
  documentation compliance.
- Run all Python, JavaScript and browser suites, standalone Java fixtures,
  staged runtime integration, Android lint, build and test compilation.
- Verify signed APK, 16 KiB ZIP/ELF alignment and API-29 native dependencies.
- Verify on actual API-29 and 16 KiB devices, including Pillow/font rendering
  and all JNI/native engine paths.
- On an unlocked isolated test handset, verify renderer recovery, idle
  reclamation, native bridge generation rejection, picker cancellation,
  reminder delivery/retries/recurrence, background RSS and permission denial.
- Exercise supported physical camera, audio, GNSS, NFC and peer-radio
  acquisition and lifecycle; record limitations, not assumed capabilities.
- Recheck accessibility and rendering across supported sizes, language
  and theme choices; preserve user data and storage schema on upgrade.
- Compare repeatable synthetic workloads before claiming memory, startup,
  CPU or battery improvement. Measure all related processes.
- Rebuild from clean source with verified native inputs; verify full
  source provenance, model licenses, transitive notices and distribution
  obligations before publication.
- Release only with an explicitly approved candidate and resolved or
  explicitly accepted outstanding gates.

Historical stability plans, memory measurements and prior implementation
guides were preserved in the private review archive; they are evidence,
not concurrent current instructions. The current review's execution logs
and outstanding task register remain external while verification is open.

## Candidate verification record

Record revision/dirty status, APK and matching instrumentation hashes,
signing certificate, device model, Android/API, page size, WebView version,
package/variant, mode, exit status, skipped/blocked assertions and evidence
location. Rendering evidence also records language, theme, viewport and
font scale. Account for optional RSS regex skips. Static and synthetic
checks are not physical checks. Previous dated results are not current
candidate results.

Run nativeLauncher, stability, lifecycleRecovery and launcherAccessibility
in the isolated verification package, including bind/cookie Retry/Home,
share admission/rejection/recreation, generation rejection and scaled
native targets. Preserve production installation and data. Keep dated hardware
acceptance evidence in the local verification archive, outside source control.

Use the isolated verification APK and matching instrumentation APK, not
production storage, for subsequent device checks. Example:
```sh
python3 android/tests/acceptance_device.py --device SERIAL --out /tmp/acceptance-device --engines
python3 android/tests/acceptance_device.py --device SERIAL --out /tmp/acceptance-api29 --require-api 29
python3 android/tests/acceptance_device.py --device SERIAL --out /tmp/acceptance-16k --require-page-size 16384
python3 android/tests/acceptance_device.py --device SERIAL --out /tmp/acceptance-foreground --foreground
```
For the engine fixture assets, use android/tests/prepare_media_stress_fixtures.py
before building the instrumentation APK. Device lock, API and page-size
mismatches are blockers, never successful tests. The foreground suite
still requires an unlocked handset; physical NFC exchange, peer-radio,
GNSS and positive camera/microphone acquisition require suitable
permissions, conditions and equipment. Static native compatibility is not
a substitute for actual API-29 or 16 KiB execution.

## Owner UI/UX iteration

After each implementation pass, run android/build-android.sh, verify the new APK against android/build/build-inputs.json and install-replace the production package on the connected Pixel 8 (adb install -r). If the owner disconnects the handset, retain the verified local APK and record installation and physical acceptance as blocked; never install on another device. Preserve existing app data and signing identity. The owner performs look-and-feel testing. This local update is not release acceptance and does not replace isolated verification or physical release gates.


## Isolated laptop-runtime promotion gate

Build the opt-in runtime-retire package and matching instrumentation APK.
Use isolated storage and a real paired laptop on the intended Wi-Fi. Record
both APK hashes, network conditions, Android/WebView versions and device
test evidence without recording credentials or private content.

- Provision the certificate and verify its fingerprint on the laptop.
  Verify correct digits plus native fingerprint approval, wrong digits,
  stale challenge, canceled approval, expiration and unauthenticated
  request rejection.
- Use shared Notes editing and reminders with a synthetic record; verify
  explicit save, reopen, conflict recovery and hidden-record exclusion.
  Changing record privacy must revoke the affected session.
- Return to Apps, allow the UI HTTP lease/WebView to drain, and perform a
  laptop write while the independent TLS lease remains active. Reopen
  Planner and verify the committed record and reminder schedule.
- Verify explicit disconnect, notification permission loss, Wi-Fi change,
  address change, VPN and process death reject further requests. Check
  screen-lock/background behavior against the existing session contract.
  Confirm no stale approval or old lease can affect a replacement session.
- After disconnect and completion of admitted work, verify actual runtime
  PID retirement, then reopen with a fresh runtime and intact saved data.
  Record process-specific memory and repeat the existing scheduler,
  recovery, mixed-workload and retirement checks on this candidate.
- Compare native Apps and in-app heading geometry at normal and enlarged
  font scales. Exercise real Cards drag, double tap, haptics, scanning,
  share, NFC and camera acquisition on the handset.

Do not enable runtime retirement in production merely because the build,
host fixtures or browser simulations pass. The physical paired-device
checks are required. No current paired-device acceptance is claimed while
the phone is disconnected.
