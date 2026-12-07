/* Requires GSAP and MorphSVGPlugin. Register the composition timeline after authoring it. */
(function (global) {
  "use strict";
  const namespace = "http://www.w3.org/2000/svg";

  function createShowreelCarrier({ svg, id, shape, color, strokeWidth = 4 }) {
    if (!svg || !/^[A-Za-z][\w-]*$/.test(id) || document.getElementById(id)) {
      throw new Error("The carrier needs an SVG and a unique identifier.");
    }
    const maskId = id + "-mask";
    const inkId = id + "-ink";
    if (document.getElementById(maskId) || document.getElementById(inkId)) {
      throw new Error("The carrier mask or ink identifier already exists.");
    }
    const create = (tag, attributes) => {
      const element = document.createElementNS(namespace, tag);
      for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
      return element;
    };
    const geometry = create("path", { id, d: shape });
    const mask = create("clipPath", { id: maskId, clipPathUnits: "userSpaceOnUse" });
    mask.append(create("use", { href: "#" + id }));
    const defs = create("defs", {});
    defs.append(geometry, mask);
    const ink = create("use", {
      id: inkId, href: "#" + id, fill: color, stroke: color,
      "stroke-width": strokeWidth, "stroke-linejoin": "round",
    });
    svg.append(defs, ink);

    function morph(timeline, shape, at, duration, { ease = "power2.inOut", shapeIndex = 0 } = {}) {
      timeline.to(geometry, { morphSVG: { shape, shapeIndex }, duration, ease }, at);
    }

    function reveal(timeline, incoming, outgoing, at, duration, options) {
      const { x, y, width, height } = svg.viewBox.baseVal;
      if (x !== 0 || y !== 0 || width <= 0 || height <= 0) {
        throw new Error("Set the SVG viewBox to 0 0 followed by the composition dimensions.");
      }
      const margin = 4;
      const full = `M-${margin} ${height + margin} L-${margin} -${margin} `
        + `L${width + margin} -${margin} L${width + margin} ${height + margin} Z`;
      timeline.set(incoming, { autoAlpha: 1, clipPath: `url(#${maskId})` }, at);
      morph(timeline, full, at, duration, options);
      timeline.set(incoming, { clipPath: "none" }, at + duration);
      if (outgoing) timeline.set(outgoing, { autoAlpha: 0 }, at + duration);
    }

    return { geometry, ink, maskId, morph, reveal };
  }

  global.GenStudioShowreel = { createShowreelCarrier };
})(window);
