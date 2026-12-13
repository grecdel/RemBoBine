/* Rembobine — petit hôte libretro sans fenêtre (« rbb-retro »).
 * Il charge un cœur libretro (bibliothèque partagée) et un jeu, puis :
 *   - écrit sur sa sortie standard des messages [type 1 octet][taille 4 octets, petit-boutiste][données] :
 *       'I' : largeur, hauteur max (u16, u16), images/s × 1000 (u32), fréquence du son (u32)
 *       'V' : une image : largeur, hauteur (u16, u16) puis les pixels en RGB565 (2 octets par pixel, ligne après ligne)
 *       'A' : du son : échantillons 16 bits stéréo entrelacés
 *       'E' : un message d'erreur (texte) juste avant de s'arrêter
 *   - lit sur son entrée standard (sans bloquer) des messages de 3 octets :
 *       'K' + u16 : touches de la manette 1 (bits libretro : B, Y, Select, Start, haut, bas, gauche, droite, A, X, L, R…)
 *       'P' + 1/0 : pause / reprise ;  'Q' : arrêt propre (sauvegarde écrite)
 * Aucune fenêtre, aucun son joué ici : c'est le programme qui le lance qui affiche et qui fait entendre.
 * Usage : rbb-retro <cœur> <jeu> <dossier système (BIOS)> <fichier de sauvegarde .srm>
 * Construction : cc -O2 -o rbb-retro rbb_retro.c -ldl   (Linux ; voir ci/retro.sh)
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <signal.h>

/* ---- l'API libretro (version 1), seulement ce qui sert ici ---- */
struct retro_system_info { const char *library_name, *library_version, *valid_extensions; bool need_fullpath, block_extract; };
struct retro_game_geometry { unsigned base_width, base_height, max_width, max_height; float aspect_ratio; };
struct retro_system_timing { double fps, sample_rate; };
struct retro_system_av_info { struct retro_game_geometry geometry; struct retro_system_timing timing; };
struct retro_game_info { const char *path; const void *data; size_t size; const char *meta; };
struct retro_variable { const char *key, *value; };
typedef void (*retro_log_printf_t)(int level, const char *fmt, ...);
struct retro_log_callback { retro_log_printf_t log; };
typedef bool (*env_t)(unsigned, void *);
typedef void (*video_t)(const void *, unsigned, unsigned, size_t);
typedef void (*sample_t)(int16_t, int16_t);
typedef size_t (*batch_t)(const int16_t *, size_t);
typedef void (*poll_t)(void);
typedef int16_t (*state_t)(unsigned, unsigned, unsigned, unsigned);
#define ENV_GET_CAN_DUPE 3
#define ENV_GET_SYSTEM_DIRECTORY 9
#define ENV_SET_PIXEL_FORMAT 10
#define ENV_GET_VARIABLE 15
#define ENV_GET_VARIABLE_UPDATE 17
#define ENV_GET_LOG_INTERFACE 27
#define ENV_GET_SAVE_DIRECTORY 31
#define ENV_SET_SYSTEM_AV_INFO 32
#define ENV_SET_GEOMETRY 37
#define ENV_GET_INPUT_BITMASKS (51 | 0x10000)
#define PIX_0RGB1555 0
#define PIX_XRGB8888 1
#define PIX_RGB565 2
#define DEVICE_JOYPAD 1
#define JOYPAD_MASK 256
#define MEMORY_SAVE_RAM 0

static struct {
	void (*init)(void), (*deinit)(void), (*run)(void);
	unsigned (*api_version)(void);
	void (*get_system_info)(struct retro_system_info *), (*get_av_info)(struct retro_system_av_info *);
	void (*set_environment)(env_t), (*set_video)(video_t), (*set_sample)(sample_t), (*set_batch)(batch_t);
	void (*set_poll)(poll_t), (*set_state)(state_t), (*set_port)(unsigned, unsigned);
	bool (*load_game)(const struct retro_game_info *);
	void (*unload_game)(void);
	void *(*mem_data)(unsigned);
	size_t (*mem_size)(unsigned);
} C;

static const char *sysdir = ".", *savefile = "";
static char savedir[4096] = ".";
static int pixfmt = PIX_0RGB1555;
static uint16_t keys = 0;
static int paused = 0, quit = 0;
static double fps = 60.0, rate = 44100.0;
static uint16_t *conv = NULL;
static size_t conv_n = 0;
static int16_t abuf[16384];
static size_t an = 0;

static void put(const void *p, size_t n) {
	const char *c = p;
	while (n) { ssize_t w = write(1, c, n); if (w < 0) { if (errno == EINTR) continue; quit = 1; return; } c += w; n -= (size_t)w; }
}
static void msg(char t, const void *a, uint32_t na, const void *b, uint32_t nb) {
	unsigned char h[5] = { (unsigned char)t, (unsigned char)(na + nb), (unsigned char)((na + nb) >> 8), (unsigned char)((na + nb) >> 16), (unsigned char)((na + nb) >> 24) };
	put(h, 5); if (na) put(a, na); if (nb) put(b, nb);
}
static void fail(const char *s) { msg('E', s, (uint32_t)strlen(s), NULL, 0); fprintf(stderr, "rbb-retro : %s\n", s); exit(1); }

static void log_cb(int level, const char *fmt, ...) {
	if (level < 2) return;   /* (seulement les avertissements et les erreurs, sur la sortie d'erreur) */
	va_list ap; va_start(ap, fmt); vfprintf(stderr, fmt, ap); va_end(ap);
}
static bool env(unsigned cmd, void *data) {
	switch (cmd) {
	case ENV_GET_CAN_DUPE: *(bool *)data = true; return true;
	case ENV_GET_SYSTEM_DIRECTORY: *(const char **)data = sysdir; return true;
	case ENV_GET_SAVE_DIRECTORY: *(const char **)data = savedir; return true;
	case ENV_SET_PIXEL_FORMAT: { int f = *(int *)data; if (f < 0 || f > 2) return false; pixfmt = f; return true; }
	case ENV_GET_LOG_INTERFACE: ((struct retro_log_callback *)data)->log = log_cb; return true;
	case ENV_GET_VARIABLE: return false;   /* réglages par défaut des cœurs */
	case ENV_GET_VARIABLE_UPDATE: *(bool *)data = false; return true;
	case ENV_GET_INPUT_BITMASKS: return true;
	case ENV_SET_SYSTEM_AV_INFO: { struct retro_system_av_info *i = data; fps = i->timing.fps; rate = i->timing.sample_rate; return true; }
	case ENV_SET_GEOMETRY: return true;
	default: return false;
	}
}
static void video(const void *data, unsigned w, unsigned h, size_t pitch) {
	if (!data || w == 0 || h == 0) return;   /* image répétée */
	if (conv_n < (size_t)w * h) { free(conv); conv_n = (size_t)w * h; conv = malloc(conv_n * 2); if (!conv) fail("mémoire"); }
	for (unsigned y = 0; y < h; y++) {
		const unsigned char *row = (const unsigned char *)data + y * pitch;
		uint16_t *o = conv + (size_t)y * w;
		if (pixfmt == PIX_RGB565) memcpy(o, row, w * 2);
		else if (pixfmt == PIX_XRGB8888) { const uint32_t *s = (const uint32_t *)row; for (unsigned x = 0; x < w; x++) { uint32_t p = s[x]; o[x] = (uint16_t)(((p >> 8) & 0xF800) | ((p >> 5) & 0x07E0) | ((p >> 3) & 0x001F)); } }
		else { const uint16_t *s = (const uint16_t *)row; for (unsigned x = 0; x < w; x++) { uint16_t p = s[x]; o[x] = (uint16_t)(((p & 0x7FE0) << 1) | ((p & 0x0200) >> 4) | (p & 0x001F)); } }
	}
	uint16_t wh[2] = { (uint16_t)w, (uint16_t)h };
	msg('V', wh, 4, conv, (uint32_t)((size_t)w * h * 2));
}
static void flush_audio(void) { if (an) { msg('A', abuf, (uint32_t)(an * 2), NULL, 0); an = 0; } }
static void sample(int16_t l, int16_t r) { if (an + 2 > sizeof abuf / 2) flush_audio(); abuf[an++] = l; abuf[an++] = r; }
static size_t batch(const int16_t *d, size_t frames) {
	size_t n = frames * 2;
	if (an + n > sizeof abuf / 2) flush_audio();
	if (n > sizeof abuf / 2) { msg('A', d, (uint32_t)(n * 2), NULL, 0); return frames; }
	memcpy(abuf + an, d, n * 2); an += n; return frames;
}
static void input_poll(void) {}
static int16_t input_state(unsigned port, unsigned dev, unsigned idx, unsigned id) {
	(void)idx;
	if (port != 0 || dev != DEVICE_JOYPAD) return 0;
	if (id == JOYPAD_MASK) return (int16_t)keys;
	return id < 16 ? (keys >> id) & 1 : 0;
}

/* entrée standard : messages de 3 octets, lus sans bloquer */
static unsigned char inb[64];
static size_t inn = 0;
static void read_input(void) {
	struct pollfd p = { 0, POLLIN, 0 };
	while (poll(&p, 1, 0) > 0) {
		if (p.revents & (POLLHUP | POLLERR) && !(p.revents & POLLIN)) { quit = 1; return; }
		ssize_t r = read(0, inb + inn, sizeof inb - inn);
		if (r <= 0) { if (r == 0) quit = 1; return; }
		inn += (size_t)r;
		size_t i = 0;
		for (; i + 3 <= inn; i += 3) {
			unsigned char t = inb[i];
			if (t == 'K') keys = (uint16_t)(inb[i + 1] | (inb[i + 2] << 8));
			else if (t == 'P') paused = inb[i + 1] != 0;
			else if (t == 'Q') quit = 1;
		}
		memmove(inb, inb + i, inn - i); inn -= i;
	}
}

static void save_ram(void) {
	if (!savefile[0] || !C.mem_size) return;
	size_t n = C.mem_size(MEMORY_SAVE_RAM); void *d = C.mem_data(MEMORY_SAVE_RAM);
	if (!n || !d) return;
	char tmp[4200]; snprintf(tmp, sizeof tmp, "%s.tmp", savefile);
	FILE *f = fopen(tmp, "wb"); if (!f) return;
	fwrite(d, 1, n, f); fclose(f); rename(tmp, savefile);
}
static void load_ram(void) {
	if (!savefile[0]) return;
	size_t n = C.mem_size(MEMORY_SAVE_RAM); void *d = C.mem_data(MEMORY_SAVE_RAM);
	FILE *f = fopen(savefile, "rb"); if (!f || !n || !d) { if (f) fclose(f); return; }
	size_t r = fread(d, 1, n, f); (void)r; fclose(f);
}

static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
#define SYM(field, name) do { *(void **)&C.field = dlsym(h, name); if (!C.field) fail("cœur incomplet : " name); } while (0)

int main(int argc, char **argv) {
	if (argc < 3) { fprintf(stderr, "usage : rbb-retro <cœur> <jeu> [dossier système] [fichier .srm]\n"); return 2; }
	signal(SIGPIPE, SIG_IGN);
	if (argc > 3) sysdir = argv[3];
	if (argc > 4) { savefile = argv[4]; snprintf(savedir, sizeof savedir, "%s", savefile); char *s = strrchr(savedir, '/'); if (s) *s = 0; else strcpy(savedir, "."); }
	void *h = dlopen(argv[1], RTLD_NOW | RTLD_LOCAL);
	if (!h) fail("cœur introuvable ou illisible");
	SYM(init, "retro_init"); SYM(deinit, "retro_deinit"); SYM(run, "retro_run"); SYM(api_version, "retro_api_version");
	SYM(get_system_info, "retro_get_system_info"); SYM(get_av_info, "retro_get_system_av_info");
	SYM(set_environment, "retro_set_environment"); SYM(set_video, "retro_set_video_refresh"); SYM(set_sample, "retro_set_audio_sample");
	SYM(set_batch, "retro_set_audio_sample_batch"); SYM(set_poll, "retro_set_input_poll"); SYM(set_state, "retro_set_input_state");
	SYM(set_port, "retro_set_controller_port_device"); SYM(load_game, "retro_load_game"); SYM(unload_game, "retro_unload_game");
	SYM(mem_data, "retro_get_memory_data"); SYM(mem_size, "retro_get_memory_size");
	if (C.api_version() != 1) fail("version de cœur inconnue");
	C.set_environment(env);
	C.init();
	C.set_video(video); C.set_sample(sample); C.set_batch(batch); C.set_poll(input_poll); C.set_state(input_state);

	struct retro_system_info si; memset(&si, 0, sizeof si); C.get_system_info(&si);
	struct retro_game_info gi = { argv[2], NULL, 0, NULL };
	void *rom = NULL;
	if (!si.need_fullpath) {
		FILE *f = fopen(argv[2], "rb"); if (!f) fail("jeu introuvable");
		fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET);
		if (n <= 0 || n > 512L * 1024 * 1024) { fclose(f); fail("fichier de jeu vide ou trop gros"); }
		rom = malloc((size_t)n); if (!rom || fread(rom, 1, (size_t)n, f) != (size_t)n) { fclose(f); fail("lecture du jeu"); }
		fclose(f); gi.data = rom; gi.size = (size_t)n;
	}
	if (!C.load_game(&gi)) fail("le cœur refuse ce jeu (format, ou fichier système manquant)");
	C.set_port(0, DEVICE_JOYPAD);
	load_ram();
	struct retro_system_av_info av; memset(&av, 0, sizeof av); C.get_av_info(&av);
	fps = av.timing.fps > 1 ? av.timing.fps : 60.0; rate = av.timing.sample_rate > 1000 ? av.timing.sample_rate : 44100.0;
	uint32_t info[3] = { (uint32_t)(av.geometry.max_width | (av.geometry.max_height << 16)), (uint32_t)(fps * 1000.0), (uint32_t)(rate + 0.5) };
	msg('I', info, sizeof info, NULL, 0);
	fcntl(0, F_SETFL, fcntl(0, F_GETFL) | O_NONBLOCK);

	double t = now(), last_save = t;
	while (!quit) {
		read_input();
		if (quit) break;
		if (paused) { flush_audio(); usleep(20000); t = now(); continue; }
		C.run();
		flush_audio();
		t += 1.0 / fps;
		double d = t - now();
		if (d > 0) { struct timespec s = { (time_t)d, (long)((d - (time_t)d) * 1e9) }; nanosleep(&s, NULL); }
		else if (d < -0.25) t = now();   /* (trop de retard : on ne cherche pas à rattraper) */
		if (now() - last_save > 30.0) { save_ram(); last_save = now(); }
	}
	save_ram();
	C.unload_game(); C.deinit();
	free(rom); free(conv);
	return 0;
}
