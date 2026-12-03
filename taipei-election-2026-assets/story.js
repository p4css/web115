"use strict";

const svgNamespace = "http://www.w3.org/2000/svg";
const numberFormat = new Intl.NumberFormat("zh-TW");
const votes = value => numberFormat.format(value);
const fixed = (value, digits = 1) => value.toFixed(digits);
const signed = (value, digits = 1) =>
  (value < 0 ? "−" : value > 0 ? "+" : "") + fixed(Math.abs(value), digits);
const share = (numerator, denominator) => 100 * numerator / denominator;

function svgNode(name, attributes = {}, text = "") {
  const node = document.createElementNS(svgNamespace, name);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  node.textContent = text;
  return node;
}

function drawTotals() {
  const { president, mayor } = electionData.national;
  const totals = [
    { key: "valid", label: "全部有效票", tone: "neutral" },
    { key: "green", label: "民進黨得票", tone: "green" }
  ];

  document.querySelector("#national-totals").innerHTML = totals.map(({ key, label, tone }) => {
    const difference = (mayor[key] - president[key]) / 10000;
    const rows = [
      { name: "2024 總統", value: president[key], color: "neutral" },
      { name: "2026 縣市長", value: mayor[key], color: tone }
    ];
    return `<div class="total-panel" data-animate>
      <h3>${label}</h3>
      <p class="total-delta" data-tone="${tone}">${signed(difference)} 萬票</p>
      ${rows.map(({ name, value, color }) => `<div class="total-row">
        <div class="total-label"><span>${name}</span><strong>${votes(value)}</strong></div>
        <div class="track" aria-hidden="true">
          <span class="grow" style="--width:${share(value, 14000000)}%; --tone:var(--${color})"></span>
        </div>
      </div>`).join("")}
    </div>`;
  }).join("");
}

function drawShares() {
  const { president, mayor, council } = electionData.national;
  const rows = [
    { title: "2024 總統", total: president.valid, parts: [
      ["民進黨", president.green, "green"],
      ["國民黨", president.blue, "blue"],
      ["民眾黨", president.teal, "teal"]
    ] },
    { title: "2026 縣市長", total: mayor.valid, parts: [
      ["民進黨", mayor.green, "green"],
      ["國民黨＋共推", mayor.blue + mayor.ally, "blue"],
      ["其他", mayor.valid - mayor.green - mayor.blue - mayor.ally, "neutral"]
    ] },
    { title: "2026 縣市議員", total: council.valid, parts: [
      ["民進黨", council.green, "green"],
      ["國民黨", council.blue, "blue"],
      ["民眾黨", council.teal, "teal"],
      ["無黨籍", council.independent, "neutral"],
      ["其他", council.valid - council.green - council.blue - council.teal - council.independent, "rust"]
    ] }
  ];

  document.querySelector("#party-shares").innerHTML = rows.map(({ title, total, parts }) =>
    `<div class="stack-row" data-animate>
      <h3>${title}</h3>
      <div class="stack-bar" aria-hidden="true">
        ${parts.map(([, count, tone], index) => `<div class="stack-segment"
          style="--width:${share(count, total)}%; --tone:var(--${tone}); --delay:${index * 110}ms"></div>`).join("")}
      </div>
      <ul class="stack-key">
        ${parts.map(([label, count, tone]) => `<li><i class="swatch" aria-hidden="true"
          style="--tone:var(--${tone})"></i>${label} <strong>${fixed(share(count, total))}%</strong></li>`).join("")}
      </ul>
    </div>`).join("");
}

function barScale(ticks) {
  const min = ticks[0];
  const max = ticks[ticks.length - 1];
  const position = value => share(value - min, max - min);
  return {
    axis: `<div class="axis-row" aria-hidden="true"><span></span><div class="axis-scale">
      ${ticks.map(value => `<span style="--pos:${position(value)}%">${value < 0 ? "−" + Math.abs(value) : value}</span>`).join("")}
    </div></div>`,
    guides: ticks.map(value => `<i class="${value === 0 ? "zero" : "guide"}"
      style="--pos:${position(value)}%"></i>`).join(""),
    bar(value) {
      return `--left:${position(Math.min(0, value))}%; --width:${Math.abs(position(value) - position(0))}%`;
    }
  };
}

function drawBars(selector, rows, ticks, unit, digits, tone) {
  const scale = barScale(ticks);
  document.querySelector(selector).innerHTML = `<div class="bars">${scale.axis}
    ${rows.map(({ name, value }) => `<div class="bar-row ${name === "臺北市" ? "highlight" : ""}" data-animate>
      <span class="bar-label">${name}</span>
      <span class="bar-body" aria-hidden="true">${scale.guides}
        <span class="grow ${value < 0 ? "negative" : ""}" style="${scale.bar(value)}; --tone:var(--${value < 0 ? "rust" : tone})"></span>
      </span>
      <strong class="end-value">${signed(value, digits)}${unit}</strong>
    </div>`).join("")}
  </div>`;
}

function drawSlopes() {
  const root = document.querySelector("#southern-slopes");
  electionData.southern.forEach((city, index) => {
    const panel = document.createElement("div");
    panel.className = "slope-panel";
    panel.setAttribute("data-animate", "");
    const title = document.createElement("h3");
    title.textContent = city.name;
    panel.append(title);

    const chart = svgNode("svg", { viewBox: "0 0 280 242", role: "img", "aria-labelledby": `slope-desc-${index}` });
    const years = ["2022", "2026"];
    const points = ["green", "blue"].map(party => years.map(year => ({
      name: city[year][party].name,
      rate: share(city[year][party].votes, city[year].valid)
    })));
    const summary = points.flatMap(series =>
      series.map((point, index) => `${years[index]} 年 ${point.name} ${fixed(point.rate)}%`));
    chart.append(svgNode("title", { id: `slope-desc-${index}` }, `${city.name}。 ${summary.join("，")}`));
    const x = [77, 224];
    const y = value => 202 - (value - 36) * 6.7;
    [40, 45, 50, 55, 60].forEach(tick => {
      chart.append(
        svgNode("line", { x1: 36, x2: 269, y1: y(tick), y2: y(tick), class: "slope-gridline" }),
        svgNode("text", { x: 31, y: y(tick) + 4, "text-anchor": "end", class: "slope-tick" }, tick + "%")
      );
    });
    years.forEach((year, index) => {
      chart.append(svgNode("text", {x: x[index], y: 226, "text-anchor": "middle", class: "slope-year" }, year));
    });
    points.forEach((series, index) => {
      const tone = index === 0 ? "var(--green)" : "var(--blue)";
      chart.append(svgNode("path", {
        d: `M${x[0]},${y(series[0].rate)} L${x[1]},${y(series[1].rate)}`,
        pathLength: 1, stroke: tone, class: "slope-path"
      }));
      series.forEach((point, yearIndex) => {
        const px = x[yearIndex];
        const py = y(point.rate);
        const mark = svgNode("g", { class: yearIndex === 1 ? "slope-end" : "" });
        mark.append(
          svgNode("circle", { cx: px, cy: py, r: 4.7, fill: tone, class: "slope-point" }),
          svgNode("text", { x: px, y: py + (index === 0 ? -11 : 21),
            "text-anchor": "middle", fill: tone, class: "slope-label" }, `${point.name} ${fixed(point.rate)}%`)
        );
        chart.append(mark);
      });
    });
    panel.append(chart);
    const gap = document.createElement("p");
    gap.className = "slope-gap";
    const margins = years.map(year =>
      fixed(share(city[year].green.votes - city[year].blue.votes, city[year].valid)));
    gap.textContent = `領先 ${margins[0]} → ${margins[1]} 個百分點`;
    panel.append(gap);
    root.append(panel);
  });
}

function districtRates(district, method) {
  return ["2022", "2026"].map(year => {
    const result = district[year];
    const denominator = method === "twoParty" ? result.green.votes + result.blue.votes : result.valid;
    return share(result.green.votes, denominator);
  });
}

function districtColor(value) {
  const fraction = Math.min(Math.abs(value) / (value < 0 ? 4 : 16), 1);
  const base = [238, 238, 222];
  const deep = value < 0 ? [166, 82, 56] : [18, 101, 66];
  return `rgb(${base.map((channel, i) => Math.round(channel + fraction * (deep[i] - channel))).join(",")})`;
}

function drawDistricts() {
  const districts = electionData.taipei.districts;
  const coverMap = document.querySelector("#cover-map");
  const map = document.querySelector("#district-map");
  const readout = document.querySelector("#district-readout");
  const bars = document.querySelector("#district-bars");
  const scale = barScale([-4, 0, 4, 8, 12, 16]);
  const defaultGain = district => {
    const [earlier, later] = districtRates(district, "valid");
    return later - earlier;
  };
  const inOrder = [...districts].sort((a, b) => defaultGain(b) - defaultGain(a));
  let method = "valid";
  let selected = inOrder[0];

  bars.innerHTML = `<div class="bars">${scale.axis}</div>`;
  const barList = bars.firstElementChild;
  const marks = inOrder.map(district => {
    const shape = svgNode("path", { d: district.path });
    shape.append(svgNode("title", {}, district.name));
    shape.addEventListener("click", () => select(district));
    map.append(shape);

    coverMap.append(svgNode("path", {
      d: district.path, fill: districtColor(defaultGain(district) * .8 - 1)
    }));

    const button = document.createElement("button");
    button.type = "button";
    button.className = "bar-row district-button";
    button.setAttribute("data-animate", "");
    button.innerHTML = `<span class="bar-label">${district.name}</span>
      <span class="bar-body" aria-hidden="true">${scale.guides}<span class="grow"></span></span>
      <strong class="end-value"></strong>`;
    button.addEventListener("click", () => select(district));
    barList.append(button);

    return { district, shape, button, bar: button.querySelector(".grow"), value: button.querySelector(".end-value") };
  });

  function select(district) {
    selected = district;
    marks.forEach(({ district, shape, button }) => {
      const isSelected = district === selected;
      shape.classList.toggle("selected", isSelected);
      button.setAttribute("aria-pressed", String(isSelected));
      if (isSelected) map.append(shape);
    });
    const [earlier, later] = districtRates(selected, method);
    readout.innerHTML = `<strong>${selected.name} ${signed(later - earlier)} 個百分點</strong>
      <span>2022 年 ${fixed(earlier)}% → 2026 年 ${fixed(later)}%</span>`;
  }

  function update() {
    marks.forEach(({ district, shape, button, bar, value }) => {
      const [earlier, later] = districtRates(district, method);
      const difference = later - earlier;
      shape.setAttribute("fill", districtColor(difference));
      bar.style.cssText = scale.bar(difference);
      bar.style.setProperty("--tone", difference < 0 ? "var(--rust)" : "var(--green)");
      bar.classList.toggle("negative", difference < 0);
      value.textContent = signed(difference);
      button.setAttribute("aria-label", `${district.name}，${signed(difference)} 個百分點`);
    });
    select(selected);
  }

  document.querySelectorAll("[name=denominator]").forEach(input => {
    input.addEventListener("change", () => {
      method = input.value;
      update();
    });
  });
  update();
}

function animateOnScroll() {
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const observer = new IntersectionObserver(entries => {
    entries.forEach(({ target, isIntersecting }) => {
      if (!isIntersecting) return;
      target.removeAttribute("data-pending");
      observer.unobserve(target);
    });
  }, { rootMargin: "0px 0px -10% 0px", threshold: .08 });

  document.querySelectorAll("[data-animate]").forEach(mark => {
    mark.setAttribute("data-pending", "");
    observer.observe(mark);
  });
}

function trackReading() {
  const nav = document.querySelector(".chapter-nav");
  const navLinks = [...nav.querySelectorAll("a")];
  const chapters = navLinks.map(link => document.querySelector(link.hash));
  const story = document.querySelector("#story");
  let current = -2;
  let frame = 0;

  function update() {
    frame = 0;
    const start = nav.offsetHeight;
    const bounds = story.getBoundingClientRect();
    const readable = bounds.height - window.innerHeight + start;
    const progress = Math.min(1, Math.max(0, (start - bounds.top) / Math.max(1, readable)));
    nav.style.setProperty("--reading", progress);
    const chapterIndex = chapters.findLastIndex(chapter =>
      chapter.getBoundingClientRect().top <= start + window.innerHeight * .27);
    if (chapterIndex === current) return;
    current = chapterIndex;
    navLinks.forEach((link, index) => {
      if (index === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  function queueUpdate() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  addEventListener("scroll", queueUpdate, { passive: true });
  addEventListener("resize", queueUpdate);
  queueUpdate();
}

drawTotals();
drawShares();
drawBars("#county-bars", electionData.countyChange.map(({ name, mayor, president }) =>
  ({ name, value: (mayor - president) / 10000 })).sort((a, b) => b.value - a.value),
  [-5, 0, 5, 10, 15], "", 1, "green");
drawBars("#coalition-bars", electionData.coalition.map(({ name, mayor, hou, ko }) =>
  ({ name, value: share(mayor - hou, ko) })), [-10, 0, 20, 40, 60], "%", 0, "blue");
drawSlopes();
drawDistricts();
animateOnScroll();
trackReading();
