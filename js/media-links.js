// Shareable links to individual recordings. Every <figure class="recording" id="…">
// gets a "#" link in its caption; clicking it copies a URL to the clipboard.
// Opening a URL with that #id scrolls to the recording and tries to start
// playback. Browsers usually block autoplay with sound on a page someone has
// just arrived at, so when play() is refused the figure gets a "press play"
// hint instead.
//
// The address bar follows the recording: starting one replaces the URL's #id
// with its own, without adding a history entry, so the URL can be copied at
// any time. The "#" link of the recording the URL names gets aria-current.
//
// Also: starting one recording pauses any other one on the page. The figure
// of the recording that is playing gets the class "playing"; one paused partway
// through gets "started".
(function () {
	const figures = document.querySelectorAll("figure.recording[id]");

	figures.forEach((figure) => {
		const caption = figure.querySelector("figcaption");
		if (!caption) return;
		const link = document.createElement("a");
		link.className = "recording-link";
		link.href = `#${figure.id}`;
		link.textContent = "#";
		link.title = "Copy a link to this recording";
		link.setAttribute("aria-label", "Copy a link to this recording");
		link.addEventListener("click", async (event) => {
			event.preventDefault();
			const url = new URL(`#${figure.id}`, location.href).href;
			setCurrent(figure);
			try {
				await navigator.clipboard.writeText(url);
				link.dataset.status = "Link copied";
			} catch {
				link.dataset.status = "Link in address bar";
			}
			setTimeout(() => delete link.dataset.status, 2000);
		});
		caption.append(" ", link);
	});

	// Point the URL at a recording, replacing the current history entry.
	// replaceState doesn't change :target, so the marker is aria-current.
	function setCurrent(figure) {
		if (location.hash !== `#${figure.id}`) history.replaceState(history.state, "", `#${figure.id}`);
		markCurrent();
	}

	function markCurrent() {
		const id = decodeURIComponent(location.hash.slice(1));
		figures.forEach((figure) => {
			const link = figure.querySelector(".recording-link");
			if (figure.id === id) link?.setAttribute("aria-current", "location");
			else link?.removeAttribute("aria-current");
		});
	}

	function media(figure) {
		return figure.querySelector("audio, video");
	}

	async function playTarget() {
		const id = decodeURIComponent(location.hash.slice(1));
		const figure = id && document.getElementById(id);
		markCurrent();
		if (!figure || !figure.matches("figure.recording")) return;
		figure.scrollIntoView({ block: "center" });
		const element = media(figure);
		if (!element) return;
		// Let Video.js finish upgrading its custom elements before touching playback.
		await Promise.all(
			["audio-player", "video-player"]
				.filter((name) => figure.querySelector(name))
				.map((name) => customElements.whenDefined(name)),
		);
		try {
			await element.play();
		} catch {
			figure.classList.add("needs-play");
			element.addEventListener("play", () => figure.classList.remove("needs-play"), { once: true });
		}
	}

	// One recording at a time.
	document.addEventListener(
		"play",
		(event) => {
			document.querySelectorAll("figure.recording audio, figure.recording video").forEach((other) => {
				if (other !== event.target && !other.paused) other.pause();
			});
			const figure = event.target.closest?.("figure.recording[id]");
			if (figure) setCurrent(figure);
		},
		true,
	);

	// Media events don't bubble, so listen in the capture phase.
	for (const type of ["play", "pause", "ended", "emptied"]) {
		document.addEventListener(
			type,
			(event) => {
				const figure = event.target.closest?.("figure.recording");
				if (!figure) return;
				const media = event.target;
				figure.classList.toggle("playing", type === "play");
				figure.classList.toggle("started", type === "pause" && media.currentTime > 0 && !media.ended);
			},
			true,
		);
	}

	// Speed corrections at play time. <source data-speed-cents="40"> plays that
	// source 40 cents faster (negative: slower), speed and pitch together, as a
	// faster or slower machine would: playbackRate with preservesPitch off. Unlike
	// Web Audio this needs no CORS, so it works for audio played from another
	// site. Our own copies are corrected when made and carry no attribute; if the
	// player falls back to an original, the original's correction applies.
	function applySpeed(element) {
		const source = [...element.querySelectorAll("source")].find((s) => s.src === element.currentSrc);
		const cents = Number(source?.dataset.speedCents) || 0;
		const rate = 2 ** (cents / 1200);
		element.preservesPitch = cents === 0;
		if ("webkitPreservesPitch" in element) element.webkitPreservesPitch = cents === 0;
		// load() resets playbackRate to defaultPlaybackRate, so set both.
		element.defaultPlaybackRate = rate;
		element.playbackRate = rate;
		// The skin's rate button would show the correction ("1.02278×") and drop it
		// when clicked, so a corrected player has none; its caption says why.
		const button = element
			.closest("audio-skin, video-skin")
			?.shadowRoot?.querySelector("media-playback-rate-button");
		if (button) button.style.display = cents ? "none" : "";
	}
	// Again on play, in case the skin rendered its button after the metadata came.
	for (const type of ["loadedmetadata", "play"]) {
		document.addEventListener(
			type,
			(event) => {
				if (event.target.closest?.("figure.recording")) applySpeed(event.target);
			},
			true,
		);
	}
	figures.forEach((figure) => {
		const element = media(figure);
		if (element && element.readyState >= 1) applySpeed(element);
	});

	window.addEventListener("hashchange", playTarget);
	if (document.readyState === "complete") {
		playTarget();
	} else {
		window.addEventListener("load", playTarget, { once: true });
	}
})();
