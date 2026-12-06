// Shareable links to individual recordings. Every <figure class="recording" id="…">
// gets a "#" link in its caption; clicking it copies a URL to the clipboard.
// Opening a URL with that #id scrolls to the recording, highlights it (via
// :target in site.css) and tries to start playback. Browsers usually block
// autoplay with sound on a page someone has just arrived at, so when play() is
// refused the figure gets a "Press play" hint instead.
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
			history.replaceState(null, "", `#${figure.id}`);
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

	function media(figure) {
		return figure.querySelector("audio, video");
	}

	async function playTarget() {
		const id = decodeURIComponent(location.hash.slice(1));
		const figure = id && document.getElementById(id);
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

	window.addEventListener("hashchange", playTarget);
	if (document.readyState === "complete") {
		playTarget();
	} else {
		window.addEventListener("load", playTarget, { once: true });
	}
})();
