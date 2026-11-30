"""GenStudio Manim Starter Scene (MIT, CPU Cairo — zero LaTeX required for geometric/text explainers).

Install Manim on demand:
    python tools/setup_env.py --with-optional manim
Preview render (fast 480p15):
    manim -ql engine/manim-kit/starter_scene.py GenStudioGeometricIntro
Final render (1080p60):
    manim -qh engine/manim-kit/starter_scene.py GenStudioGeometricIntro
"""
from manim import (
    BLUE_E,
    Create,
    FadeIn,
    FadeOut,
    Polygon,
    RegularPolygon,
    Rotate,
    Scene,
    Text,
    VGroup,
    Write,
    config,
)

# Brand-adaptable tokens (override per project BRAND.md)
BG_HEX = "#F4EFE6"
INK_HEX = "#1C1B18"
ACCENT_HEX = "#B34028"
config.background_color = BG_HEX


class GenStudioGeometricIntro(Scene):
    """Example geometric star-polygon construction (zero LaTeX dependency)."""

    def construct(self):
        sq1 = RegularPolygon(n=4, color=INK_HEX, stroke_width=4).scale(1.8)
        sq2 = RegularPolygon(n=4, color=ACCENT_HEX, stroke_width=4).scale(1.8).rotate(0.785398)
        ring = RegularPolygon(n=8, color=BLUE_E, stroke_width=3).scale(2.35)
        star = VGroup(sq1, sq2, ring)

        title = Text("Geometrik Oran ve Simetri", color=INK_HEX, font_size=40).to_edge("down", buff=0.7)

        self.play(Create(sq1), run_time=0.8)
        self.play(Create(sq2), Rotate(sq1, angle=0.3927), run_time=1.0)
        self.play(Create(ring), Write(title), run_time=1.0)
        self.wait(0.8)
        self.play(FadeOut(star), FadeOut(title), run_time=0.6)
