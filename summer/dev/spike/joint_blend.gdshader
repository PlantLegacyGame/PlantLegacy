shader_type spatial;
render_mode cull_back, diffuse_burley, specular_schlick_ggx;

// The two behaviours the spike is testing, ported from DESIGN.md Part 14.1.2:
// near an end a capsule stops being a cylinder and becomes a sphere around the
// joint, so the two capsules that meet there share one continuous normal and
// the seam reads as a collar instead of two rims.

uniform vec3 sun_color : source_color = vec3(0.93, 0.89, 0.85);
uniform float collar : hint_range(0.0, 1.5) = 0.62;
uniform float collar_span : hint_range(0.05, 0.9) = 0.42;

varying vec3 v_color;
varying float v_leaf;

void vertex() {
	vec4 custom = INSTANCE_CUSTOM;
	v_color = custom.rgb;
	v_leaf = custom.a;

	float t = smoothstep(1.0 - collar_span, 1.0, abs(VERTEX.y));
	float bulge = 1.0 + collar * t * t;
	VERTEX.x *= bulge;
	VERTEX.z *= bulge;

	vec3 joint_normal = normalize(vec3(VERTEX.x, VERTEX.y * 0.8, VERTEX.z));
	NORMAL = normalize(mix(NORMAL, joint_normal, t));
}

void fragment() {
	ALBEDO = v_color;
	ROUGHNESS = mix(0.94, 0.7, v_leaf);
	SPECULAR = 0.22;

	// A rim keeps a thin stem legible against the soil (art-bible pillar 2),
	// and one sun colour rather than a second light rig (pillar 1).
	float rim = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 3.0);
	EMISSION = v_color * rim * 0.12 + sun_color * rim * 0.05;
}
