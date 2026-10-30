"""Camera, music, video and party."""
import math

from kit import (P, Path, arc, blob, body, capsule, circle, ellipse, fill, glyph, item, line, poly, quad, rect, ring, rpoly, rrect,
                 sparkle, star, stroke)

CAT = 'media'

item('camera', CAT, 'photo, picture, photography, snapshot, shoot, instagram', [
    body(rrect(36, 16, 34, 18, 6), 'p-12', form='plate', depth=0),
    body(rrect(6, 28, 116, 84, 18), 'p', form='plate'),
    body(circle(64, 70, 30), 's'), body(circle(64, 70, 20), 'k', shine=False), fill(circle(57, 63, 6), 'w', o=0.7),
    body(circle(102, 46, 6), 'a', shine=False),
], p='slate', s='silver', a='orange')

item('video-camera', CAT, 'video, record, film, vlog, camera, shoot', [
    body(rpoly([(86, 58), (120, 38), (120, 96), (86, 76)], 6), 'p-12', form='plate', depth=0),
    body(rrect(6, 30, 86, 72, 16), 'p', form='plate'), body(circle(22, 48, 6), 'a', shine=False),
], p='red', a='white')

item('clapperboard', CAT, 'film, movie, action, scene, production, take', [
    body(rrect(10, 46, 108, 70, 9), 'p', form='plate'),
    body(rpoly([(10, 30), (110, 14), (114, 36), (12, 46)], 4), 'p', form='plate', depth=2),
    fill(P(poly([(24, 28), (40, 26), (30, 44), (16, 45)]), poly([(56, 23), (72, 20), (62, 39), (46, 41)]), poly([(88, 18), (104, 15), (94, 34), (78, 36)])), 'w',
         clip=rpoly([(10, 30), (110, 14), (114, 36), (12, 46)], 4)),
    fill(P(rect(24, 46, 18, 12), rect(60, 46, 18, 12), rect(96, 46, 18, 12)), 'w', clip=rrect(10, 46, 108, 70, 9)),
    stroke(line((26, 82), (100, 82)), 'w-40', 6), stroke(line((26, 98), (76, 98)), 'w-40', 6),
], p='black')

item('play-button', CAT, 'play, video, watch, start, stream, youtube', [
    body(rrect(6, 18, 116, 92, 28), 'p', form='plate'), body(rpoly([(50, 40), (90, 64), (50, 88)], 6), 'w', shine=False),
], p='red')

item('music-note', CAT, 'music, song, audio, sound, melody, track', [
    body(rpoly([(52, 30), (110, 12), (110, 28), (52, 46)], 3), 'p', form='plate', depth=0),
    body(capsule(54, 34, 54, 96, 5), 'p', form='flat'), body(capsule(106, 18, 106, 84, 5), 'p', form='flat'),
    body(ellipse(40, 98, 18, 14).rot(-20, 40, 98), 'p'), body(ellipse(92, 86, 18, 14).rot(-20, 92, 86), 'p'),
], p='purple')

item('headphones', CAT, 'music, listen, audio, podcast, sound, focus', [
    stroke(arc(64, 72, 46, 180, 360), 'p', 11),
    body(rrect(10, 66, 26, 50, 12), 'p', form='plate'), body(rrect(92, 66, 26, 50, 12), 'p', form='plate'),
    body(rrect(28, 72, 14, 38, 6), 's', form='flat'), body(rrect(86, 72, 14, 38, 6), 's', form='flat'),
], p='slate', s='pink')

item('tv', CAT, 'television, show, watch, screen, broadcast, series', [
    stroke(line((44, 6), (62, 24), (84, 6)), 's', 5),
    body(rrect(6, 24, 116, 82, 16), 'p', form='plate'), fill(rrect(16, 34, 76, 62, 10), 'a'),
    body(circle(106, 48, 6), 's', shine=False), body(circle(106, 66, 6), 's', shine=False),
    body(rrect(24, 104, 14, 14, 3), 'p-20', form='flat'), body(rrect(90, 104, 14, 14, 3), 'p-20', form='flat'),
], p='brown', s='slate', a='sky')

item('game-controller', CAT, 'gaming, play, video game, fun, gamer, console', [
    body(blob([(30, 34), (98, 34), (118, 70), (112, 100), (92, 98), (76, 80), (52, 80), (36, 98), (16, 100), (10, 70)], 0.9), 'p'),
    fill(rrect(26, 52, 28, 10, 3), 'w', o=0.9), fill(rrect(35, 43, 10, 28, 3), 'w', o=0.9),
    body(circle(86, 50, 6), 's', shine=False), body(circle(98, 62, 6), 'a', shine=False),
], p='slate', s='green', a='red')

item('gift', CAT, 'present, birthday, giveaway, surprise, bonus, reward', [
    body(rrect(14, 54, 100, 64, 8), 'p', form='plate'), body(rrect(8, 38, 112, 22, 7), 'p+10', form='plate', depth=2),
    fill(rect(56, 38, 16, 80), 's', clip=rrect(8, 38, 112, 80, 8)),
    body(rpoly([(64, 38), (34, 14), (28, 36)], 8), 's', shine=False), body(rpoly([(64, 38), (94, 14), (100, 36)], 8), 's', shine=False),
], p='red', s='gold')

item('party-popper', CAT, 'celebrate, congrats, party, launch, success, confetti', [
    body(rpoly([(8, 120), (38, 46), (82, 90)], 5), 'p', form='plate', depth=0),
    fill(P(poly([(26, 74), (34, 68), (54, 92), (48, 98)])), 's', clip=rpoly([(8, 120), (38, 46), (82, 90)], 5)),
    *[fill(rrect(x, y, 6, 12, 2).rot(r, x, y), c) for x, y, r, c in ((60, 20, 25, 's'), (96, 34, -30, 'a'), (106, 70, 40, '#3B8CFF'), (80, 8, -15, '#35C36B'))],
    *[fill(circle(x, y, r), c) for x, y, r, c in ((80, 46, 5, '#FF6FA0'), (110, 16, 4, 's'), (62, 54, 3.5, 'a'), (112, 96, 4, '#35C36B'))],
    stroke(quad(54, 62, 60, 40, 80, 30), 'a', 4), stroke(quad(70, 76, 92, 70, 104, 52), '#3B8CFF', 4),
], p='purple', s='gold', a='red')

item('balloon', CAT, 'party, birthday, celebrate, fun, festive, anniversary', [
    stroke(Path([('M', 64, 98), ('C', 56, 108, 72, 114, 62, 126)]), 'k', 2.5, o=0.6),
    body(Path([('M', 64, 98), ('C', 30, 90, 20, 62, 22, 46), ('C', 24, 20, 44, 6, 64, 6), ('C', 84, 6, 104, 20, 106, 46), ('C', 108, 62, 98, 90, 64, 98), ('Z',)]), 'p'),
    body(rpoly([(58, 104), (70, 104), (64, 96)], 2), 'p-12', form='flat'),
], p='red')

item('confetti', CAT, 'celebrate, party, success, festive, congratulations, win', [
    *[fill(rrect(x, y, 7, 14, 2.5).rot(r, x + 3, y + 7), c) for x, y, r, c in
      ((20, 18, 25, 'p'), (56, 10, -30, 's'), (92, 22, 50, 'a'), (34, 52, -50, 's'), (74, 50, 20, 'p'), (104, 60, -20, '#35C36B'),
       (16, 90, 60, 'a'), (52, 92, -15, '#35C36B'), (88, 98, 35, 'p'))],
    *[fill(circle(x, y, 5), c) for x, y, c in ((40, 34, 'a'), (86, 38, '#35C36B'), (60, 72, 'p'), (24, 66, 's'), (106, 88, 's'), (72, 118, 'a'))],
], p='purple', s='gold', a='red')

item('ticket', CAT, 'event, admission, pass, concert, show, entry', [
    body(rrect(6, 30, 116, 68, 10) + circle(6, 64, 12) + circle(122, 64, 12), 'p', form='plate'),
    *[fill(circle(86, y, 2.5), 'p-30') for y in (40, 52, 64, 76, 88)],
    fill(star(46, 64, 18, 8, 5, rr=1.5), 'w', o=0.9),
], p='orange')
