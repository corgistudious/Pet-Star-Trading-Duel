// Per-body-type pet motion by UV warping (works on any single transparent sprite; no extra frames needed).
// body: 0 quadruped, 1 biped, 2 winged, 3 serpent, 4 floating. move: 0 idle … 1 walk … 2 run.
shader_type canvas_item;
uniform int body = 0;
uniform float move = 0.0;
uniform float phase = 0.0;
uniform float flash = 0.0;        // hit flash (white)
uniform float glow = 0.0;         // skill charge (gold rim)
uniform float dissolve = 0.0;     // defeat
uniform vec4 tint : source_color = vec4(1.0);
uniform float sleep = 0.0;        // slow deep breathing

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void fragment() {
	vec2 uv = UV;
	float t = TIME * (1.0 + move * 2.2) + phase;
	float breathe = sin(TIME * (sleep > 0.5 ? 1.2 : 2.4) + phase) * (sleep > 0.5 ? 0.025 : 0.012);
	// breathing: stretch from the feet (bottom) up
	uv.y = 1.0 - (1.0 - uv.y) * (1.0 - breathe);
	float low = smoothstep(0.62, 0.95, uv.y);          // leg zone weight
	float high = 1.0 - smoothstep(0.15, 0.6, uv.y);    // upper body zone
	if (body == 0) {           // quadruped: front/back legs alternate, slight body bob
		float side = uv.x < 0.5 ? 0.0 : 3.14159;
		uv.x += sin(t * 7.0 + side) * 0.018 * low * move;
		uv.y += abs(sin(t * 7.0)) * 0.012 * move * (1.0 - low);
	} else if (body == 1) {    // biped: left/right legs alternate, sway of the torso
		float side = uv.x < 0.5 ? 0.0 : 3.14159;
		uv.y += max(0.0, sin(t * 6.0 + side)) * 0.03 * low * move;
		uv.x += sin(t * 3.0) * 0.012 * high * (0.4 + move);
	} else if (body == 2) {    // winged: outer upper parts flap, gentle hover
		float wing = smoothstep(0.18, 0.0, min(uv.x, 1.0 - uv.x) - 0.12) * high;
		uv.y += sin(t * 9.0) * 0.06 * wing * (0.5 + move);
		uv.y += sin(t * 2.0) * 0.012;
	} else if (body == 3) {    // serpent: travelling wave down the body
		uv.x += sin(uv.y * 9.0 - t * 4.0) * 0.022 * (0.4 + move);
	} else {                   // floating: squash & stretch bounce
		float b = sin(t * 3.0);
		uv = (uv - vec2(0.5, 1.0)) * vec2(1.0 + b * 0.03, 1.0 - b * 0.03) + vec2(0.5, 1.0);
		uv.y += sin(t * 2.0) * 0.02;
	}
	vec4 c = texture(TEXTURE, clamp(uv, 0.0, 1.0));
	if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) c.a = 0.0;
	c *= tint;
	c.rgb = mix(c.rgb, vec3(1.0), flash * c.a);
	// skill glow: brighten edges
	float edge = c.a * (1.0 - texture(TEXTURE, clamp(uv + vec2(0.01, 0.0), 0.0, 1.0)).a * texture(TEXTURE, clamp(uv - vec2(0.01, 0.0), 0.0, 1.0)).a);
	c.rgb += vec3(1.0, 0.85, 0.35) * glow * (0.35 + edge);
	if (dissolve > 0.0 && hash(floor(UV * 64.0)) < dissolve) c.a = 0.0;
	COLOR = c;
}
