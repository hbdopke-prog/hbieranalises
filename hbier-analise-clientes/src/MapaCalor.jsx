import React, { useEffect, useMemo, useRef, useState } from "react";

/*
  Mapa por cidade (mapa de calor ou bolhas). Coordenadas: tabela IBGE em geoCidades.json (carregada só quando o mapa abre).
  Props: pontos = [{ cidade, uf, valor, clientes }], fmt = (valor) => texto, medidaRotulo = "Faturamento"
*/
const OURO = "#C99700", VERDE = "#3FAE5F", VERMELHO = "#E10600", LARANJA = "#E8892B", CINZA = "#8a948d";
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
const fmtNum = (v, d = 0) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: d });
const corEscala = t => (t > 0.75 ? VERMELHO : t > 0.5 ? LARANJA : t > 0.25 ? OURO : VERDE);

export default function MapaCalor({ pontos, fmt, medidaRotulo = "Faturamento", altura = 460, vazio = "Sem dados para mostrar no mapa." }) {
  const divRef = useRef(null);
  const mapRef = useRef(null);
  const camadaRef = useRef(null);
  const libsRef = useRef(null);
  const heatRef = useRef(null);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState("");
  const [modo, setModo] = useState("calor");
  const [geo, setGeo] = useState(null);
  const [geoB, setGeoB] = useState(null);
  const fmtRef = useRef(fmt); fmtRef.current = fmt; // o texto do tooltip não deve redesenhar o mapa a cada render

  // carrega leaflet + tabela de cidades uma vez
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const L = (await import("leaflet")).default;
        await import("leaflet/dist/leaflet.css");
        const { HeatLayer } = await import("leaflet.heat"); // versão 1.0.1: exporta a classe (não usa L global)
        heatRef.current = HeatLayer;
        const g = (await import("./geoCidades.json")).default;
        const gb = (await import("./geoBairros.json")).default;
        if (!vivo) return;
        libsRef.current = L; setGeo(g); setGeoB(gb); setPronto(true);
      } catch (e) { if (vivo) setErro("Não foi possível carregar o mapa: " + (e.message || e)); }
    })();
    return () => { vivo = false; };
  }, []);

  // cidades com coordenada, somadas (cidade|UF)
  const { locais, semCoord, total } = useMemo(() => {
    if (!geo || !geoB) return { locais: [], semCoord: [], total: 0 };
    const mp = {};
    const sem = {};
    let tot = 0;
    for (const p of pontos || []) {
      if (!(p.valor > 0)) continue;
      tot += p.valor;
      // Santa Cruz: ponto por bairro quando o cliente tem bairro conhecido (aba pdv_bairro); senão, centro da cidade
      const bairroN = norm(p.bairro);
      const cb = bairroN && geoB && geoB[bairroN];
      const k = cb ? "B|" + bairroN : norm(p.cidade) + "|" + norm(p.uf);
      const c = cb || geo[k];
      if (!c) { const rot = (p.cidade || "(sem cidade)") + (p.uf ? "/" + p.uf : ""); sem[rot] = (sem[rot] || 0) + p.valor; continue; }
      const o = mp[k] || (mp[k] = { k, cidade: cb ? p.bairro.charAt(0) + p.bairro.slice(1).toLowerCase() + " · " + p.cidade : p.cidade, uf: p.uf, lat: c[0], lng: c[1], valor: 0, clientes: 0 });
      o.valor += p.valor; o.clientes += p.clientes || 0;
    }
    return { locais: Object.values(mp).sort((a, b) => b.valor - a.valor), semCoord: Object.entries(sem).sort((a, b) => b[1] - a[1]), total: tot };
  }, [geo, geoB, pontos]);

  // cria o mapa
  useEffect(() => {
    if (!pronto || !divRef.current || mapRef.current) return;
    const L = libsRef.current;
    const m = L.map(divRef.current, { scrollWheelZoom: false, zoomControl: true, worldCopyJump: false }).setView([-29.7, -52.4], 7);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "&copy; OpenStreetMap" }).addTo(m);
    mapRef.current = m;
    return () => { m.remove(); mapRef.current = null; camadaRef.current = null; };
  }, [pronto]);

  // desenha a camada
  useEffect(() => {
    const m = mapRef.current, L = libsRef.current;
    if (!pronto || !m || !L) return;
    if (camadaRef.limpa) { camadaRef.limpa(); camadaRef.limpa = null; }
    if (camadaRef.current) { m.removeLayer(camadaRef.current); camadaRef.current = null; }
    if (!locais.length) return;
    const max = locais[0].valor;
    const grupo = L.layerGroup();
    let heat = null;
    if (modo === "calor") {
      const pts = locais.map(o => [o.lat, o.lng, Math.max(0.2, Math.sqrt(o.valor / max))]);
      heat = new heatRef.current(pts, { radius: 30, blur: 24, maxZoom: 10, max: 1, minOpacity: 0.45, gradient: { 0.2: VERDE, 0.5: OURO, 0.8: LARANJA, 1: VERMELHO } });
      heat.addTo(grupo);
    }
    const marcas = [];
    // bolhas: no modo "calor" ficam bem discretas só para dar o toque com o nome da cidade
    locais.forEach(o => {
      const t = Math.sqrt(o.valor / max);
      const r = modo === "bolhas" ? 5 + 22 * t : 4;
      const mk = L.circleMarker([o.lat, o.lng], { radius: r, color: modo === "bolhas" ? corEscala(t) : "#ffffff", weight: modo === "bolhas" ? 1 : 0.6, fillColor: corEscala(t), fillOpacity: modo === "bolhas" ? 0.55 : 0.9 })
        .bindTooltip(`<b>${o.cidade}${o.uf ? "/" + o.uf : ""}</b><br>${medidaRotulo}: ${fmtRef.current(o.valor)}${o.clientes ? `<br>${fmtNum(o.clientes)} cliente${o.clientes > 1 ? "s" : ""}` : ""}<br>${((o.valor / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do total`);
      mk.addTo(grupo); marcas.push([mk, r]);
    });
    grupo.addTo(m);
    camadaRef.current = grupo;
    // enquadra: cidades que concentram 95% do valor (evita um ponto longe esticar o mapa)
    let ac = 0; const principais = [];
    for (const o of locais) { principais.push([o.lat, o.lng]); ac += o.valor; if (ac / total >= 0.95) break; }
    if (principais.length === 1) m.setView(principais[0], 9); else m.fitBounds(principais, { padding: [30, 30], maxZoom: 10 });
    setTimeout(() => m.invalidateSize(), 50);
    // ao dar zoom, bolhas e manchas de calor crescem junto (referência: zoom do enquadramento inicial)
    let z0 = m.getZoom();
    const ajusta = () => {
      if (z0 === null) z0 = m.getZoom();
      const f = Math.min(8, Math.max(0.6, Math.pow(1.6, m.getZoom() - z0)));
      marcas.forEach(([mk, r]) => mk.setRadius(r * f));
      if (heat) heat.setOptions({ radius: 30 * f, blur: 24 * f });
    };
    m.on("zoomend", ajusta);
    camadaRef.limpa = () => m.off("zoomend", ajusta);
  }, [pronto, locais, modo, medidaRotulo, total]);

  const btn = on => ({ background: on ? OURO : "transparent", color: on ? "#0E1510" : "#bbb", border: `1px solid ${on ? OURO : "#444"}`, borderRadius: 16, padding: "4px 12px", fontSize: 12, cursor: "pointer", fontWeight: 700 });
  if (erro) return <div style={{ color: "#ffb4a8", fontSize: 13 }}>⚠️ {erro}</div>;
  const top = locais.slice(0, 10);
  const pctSem = semCoord.reduce((s, x) => s + x[1], 0) / (total || 1);
  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <button style={btn(modo === "calor")} onClick={() => setModo("calor")}>🔥 Calor</button>
        <button style={btn(modo === "bolhas")} onClick={() => setModo("bolhas")}>⚪ Bolhas</button>
        <span style={{ color: CINZA, fontSize: 12 }}>{locais.length} locais no mapa (bairros de Santa Cruz e demais cidades) · quanto mais quente (vermelho), maior o {medidaRotulo.toLowerCase()}</span>
      </div>
      {!pronto ? <div style={{ color: "#aaa", padding: 20 }}>Carregando mapa…</div> : !locais.length ? <div style={{ color: CINZA, padding: 12 }}>{vazio}</div> : null}
      <div ref={divRef} style={{ height: altura, width: "100%", borderRadius: 10, border: "1px solid #2E3831", overflow: "hidden", display: pronto && locais.length ? "block" : "none", background: "#0E1510" }} />
      {top.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ color: "#fff", fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Maiores locais</div>
          <div style={{ overflow: "auto", maxHeight: 280 }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead><tr>{["Local", "UF", medidaRotulo, "% do total", "Clientes"].map((h, i) => <th key={h} style={{ textAlign: i < 2 ? "left" : "right", padding: "6px 8px", color: OURO, fontSize: 11, textTransform: "uppercase", borderBottom: "1px solid #2E3831" }}>{h}</th>)}</tr></thead>
              <tbody>
                {top.map(o => (
                  <tr key={o.k}>
                    <td style={{ padding: "5px 8px", color: "#ddd", fontSize: 13, borderBottom: "1px solid #232D26" }}>{o.cidade}</td>
                    <td style={{ padding: "5px 8px", color: "#ddd", fontSize: 13, borderBottom: "1px solid #232D26" }}>{o.uf}</td>
                    <td style={{ padding: "5px 8px", color: "#ddd", fontSize: 13, textAlign: "right", borderBottom: "1px solid #232D26" }}>{fmt(o.valor)}</td>
                    <td style={{ padding: "5px 8px", color: "#ddd", fontSize: 13, textAlign: "right", borderBottom: "1px solid #232D26" }}>{((o.valor / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</td>
                    <td style={{ padding: "5px 8px", color: "#ddd", fontSize: 13, textAlign: "right", borderBottom: "1px solid #232D26" }}>{o.clientes ? fmtNum(o.clientes) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {semCoord.length > 0 && (
        <div style={{ color: CINZA, fontSize: 12, marginTop: 8 }}>
          {semCoord.length} cidade(s) sem localização no mapa ({(pctSem * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do total): {semCoord.slice(0, 6).map(x => x[0]).join(", ")}{semCoord.length > 6 ? "…" : ""}
        </div>
      )}
    </div>
  );
}
