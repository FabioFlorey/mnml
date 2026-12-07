/* Pilot-only exec trampoline. Keep the actual engine PID and stdio unchanged.
 * Linux PDEATHSIG is tied to the creating thread: Python spawns through a
 * single long-lived launcher thread, never a request thread. The inherited
 * shared flock protects scratch cleanup until the engine actually exits. */
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <signal.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <unistd.h>

/** Return whether an absolute engine path has an admitted bundled executable basename; caller supplies the trusted native directory. */
static int allowed(const char *path) {
    const char *name = strrchr(path, '/');
    if (!name || path[0] != '/') return 0;
    ++name;
    return !strcmp(name, "libpea_ffmpeg.so") || !strcmp(name, "libpea_ffprobe.so") ||
           !strcmp(name, "libpea_whisper.so") || !strcmp(name, "libpea_raw.so") ||
           !strcmp(name, "libpea_qjs.so");
}

/** Arm parent-death handling, verify the expected parent and owned lock file, then exec the admitted engine while retaining a shared lock. Return 125 for rejected admission or 126 for exec failure; success does not return. */
int main(int argc, char **argv) {
    if (argc < 4 || argv[2][0] != '/' || !allowed(argv[3])) return 125;
    char *end = NULL;
    errno = 0;
    long parent = strtol(argv[1], &end, 10);
    if (errno || !end || *end || parent <= 1 || parent > INT_MAX) return 125;
    /* Close the fork-to-prctl race before touching any job file. */
    if (prctl(PR_SET_PDEATHSIG, SIGKILL) || getppid() != (pid_t)parent) return 125;
    int fd = open(argv[2], O_RDWR | O_NOFOLLOW);
    if (fd < 0) return 125;
    struct stat st;
    if (fstat(fd, &st) || !S_ISREG(st.st_mode) || st.st_uid != getuid()) return 125;
    if (flock(fd, LOCK_SH) || getppid() != (pid_t)parent) return 125;
    /* Deliberately leave fd open across exec; it is released by kernel on exit.
     * No extra wrapper process, signal translation or output buffering. */
    execv(argv[3], argv + 3);
    return 126;
}
