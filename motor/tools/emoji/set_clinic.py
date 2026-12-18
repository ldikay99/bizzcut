"""Health, dental and clinic: clean whites, teals and blues; the medical cross in p so a clinic brand recolours it."""
import math

from kit import (P, Path, arc, blob, body, capsule, circle, curve, ellipse, fill, glyph, heart, item, line, poly, quad, rect, ring, rpoly,
                 rrect, sparkle, stroke)

CAT = 'clinic'

TOOTH = Path([('M', 64, 24), ('C', 74, 14, 98, 6, 108, 26), ('C', 116, 44, 104, 62, 100, 78), ('C', 96, 96, 94, 120, 82, 120),
              ('C', 72, 120, 74, 92, 64, 92), ('C', 54, 92, 56, 120, 46, 120), ('C', 34, 120, 32, 96, 28, 78),
              ('C', 24, 62, 12, 44, 20, 26), ('C', 30, 6, 54, 14, 64, 24), ('Z',)])


def plus_shape(cx, cy, s, t, r=4):
    return rpoly([(cx - t, cy - s), (cx + t, cy - s), (cx + t, cy - t), (cx + s, cy - t), (cx + s, cy + t), (cx + t, cy + t),
                  (cx + t, cy + s), (cx - t, cy + s), (cx - t, cy + t), (cx - s, cy + t), (cx - s, cy - t), (cx - t, cy - t)], r)


item('tooth', CAT, 'dentist, dental, teeth, smile, oral care, molar', [body(TOOTH, 'p', light=(0.32, 0.22))], p='white')

item('tooth-sparkle', CAT, 'clean teeth, whitening, healthy smile, dental care, bright, fresh', [
    body(TOOTH.scale(0.86, 0.86, 56, 70), 'p', light=(0.32, 0.22)), sparkle(104, 22, 18, 's'), sparkle(112, 60, 9, 's'), sparkle(20, 18, 8, 's'),
], p='white', s='sky')

item('toothbrush', CAT, 'brush, dental hygiene, teeth, clean, oral care, routine', [
    body(capsule(14, 114, 84, 44, 8), 'p', form='cyl'),
    body(rrect(70, 22, 46, 18, 6).rot(-45, 93, 31), 'p', form='plate', depth=0),
    fill(P(*[rrect(76 + i * 8, 4, 5, 18, 2) for i in range(5)]).rot(-45, 93, 31), 's'),
], p='teal', s='white')

item('stethoscope', CAT, 'doctor, checkup, medical, health, exam, physician', [
    stroke(Path([('M', 28, 10), ('L', 28, 48), ('C', 28, 72, 64, 72, 64, 48), ('L', 64, 10)]), 'p', 7),
    stroke(Path([('M', 46, 66), ('L', 46, 92), ('C', 46, 118, 96, 118, 96, 92), ('L', 96, 80)]), 'p', 7),
    body(circle(28, 10, 5.5), 's', shine=False), body(circle(64, 10, 5.5), 's', shine=False),
    body(circle(96, 70, 16), 's'), body(circle(96, 70, 9), 'p', shine=False),
], p='slate', s='silver')

item('pill', CAT, 'medicine, tablet, pharmacy, treatment, dose, drug', [
    body(capsule(26, 102, 102, 26, 22), 'w', form='plate', depth=0),
    body(capsule(26, 102, 102, 26, 22), 'p', clip=poly([(-100, -100), (228, 228), (-100, 228)])),
], p='red')

item('capsule-pill', CAT, 'medicine, vitamin, supplement, pharmacy, capsule, dose', [
    body(capsule(30, 98, 98, 30, 22), 'w'),
    body(capsule(30, 98, 98, 30, 22), 'p', clip=poly([(-100, -100), (228, 228), (-100, 228)])),
], p='blue')

item('medical-cross', CAT, 'health, clinic, hospital, first aid, care, emergency', [body(plus_shape(64, 64, 56, 20, 9), 'p', form='plate')], p='red')

item('syringe', CAT, 'vaccine, injection, shot, vaccination, dose, needle', [
    body(rrect(36, 30, 32, 76, 8).rot(45, 64, 64), 'w', form='cyl'),
    fill(rrect(36, 62, 32, 42, 6).rot(45, 64, 64), 'p', o=0.85),
    *[stroke(line((44, 50 + i * 12), (52, 50 + i * 12)).rot(45, 64, 64), 'k', 2.5, o=0.5) for i in range(4)],
    body(rrect(46, 16, 12, 16, 3).rot(45, 64, 64), 's', form='flat'), body(rrect(36, 8, 32, 10, 4).rot(45, 64, 64), 's', form='plate', depth=0),
    stroke(line((52, 106), (52, 126)).rot(45, 64, 64), 's', 3),
], p='sky', s='slate')

item('thermometer', CAT, 'fever, temperature, sick, flu, health, measure', [
    body(capsule(64, 18, 64, 84, 14), 'w', form='cyl'), body(circle(64, 100, 20), 'p'),
    body(capsule(64, 40, 64, 92, 6), 'p', form='flat'),
    *[stroke(line((76, y), (84, y)), 'k', 3, o=0.45) for y in (30, 42, 54, 66)],
], p='red')

item('bandage', CAT, 'injury, first aid, plaster, heal, care, wound', [
    body(capsule(20, 108, 108, 20, 22), 'p', form='plate', depth=0),
    body(rrect(44, 44, 40, 40, 8).rot(-45, 64, 64), 'p-12', form='flat'),
    fill(P(*[circle(64 + dx, 64 + dy, 2.6) for dx in (-9, 0, 9) for dy in (-9, 0, 9)]).rot(-45, 64, 64), 'p-35'),
], p='tan')

item('heartbeat', CAT, 'ecg, cardiology, pulse, vital signs, health, monitor', [
    body(rrect(6, 18, 116, 92, 18), 'p', form='plate'),
    *glyph(line((16, 66), (38, 66), (48, 44), (60, 90), (72, 34), (82, 74), (90, 66), (112, 66)), 's', 7),
], p='navy', s='mint')

item('first-aid-kit', CAT, 'emergency, health, kit, safety, care, aid', [
    stroke(rrect(44, 14, 40, 24, 8), 'p-28', 8),
    body(rrect(8, 30, 112, 86, 16), 'p', form='plate'), body(plus_shape(64, 73, 26, 9, 4), 'w', form='plate', depth=2),
], p='red')

item('clipboard-medical', CAT, 'medical record, report, checkup, form, patient, history', [
    body(rrect(14, 14, 100, 108, 14), 'p', form='plate'), fill(rrect(24, 26, 80, 88, 6), 'w'),
    body(rrect(40, 6, 48, 18, 7), 's', form='plate', depth=2),
    body(plus_shape(64, 56, 16, 6, 2.5), 'a', form='flat'),
    stroke(line((40, 86), (88, 86)), 'w-30', 6), stroke(line((40, 100), (76, 100)), 'w-30', 6),
], p='teal', s='slate', a='red')

item('dna', CAT, 'genetics, science, biology, research, lab, health', [
    *[stroke(line((64 + 26 * math.sin(y / 15), y), (64 - 26 * math.sin(y / 15), y)), 's', 5) for y in range(20, 112, 13)],
    *glyph(curve([(64 + 28 * math.sin(y / 15), y) for y in range(8, 124, 8)], 1.0), 'p', 9),
    *glyph(curve([(64 - 28 * math.sin(y / 15), y) for y in range(8, 124, 8)], 1.0), 'a', 9),
], p='blue', s='silver', a='pink')

item('hospital', CAT, 'clinic, medical center, emergency, care, building, health', [
    body(rrect(10, 34, 108, 86, 8), 'w', form='plate'), body(rrect(38, 10, 52, 40, 8), 'w', form='plate', depth=0),
    body(plus_shape(64, 30, 14, 5, 2), 'p', form='flat'),
    fill(P(*[rrect(x, y, 14, 12, 2) for x in (20, 94) for y in (50, 72)]), 's'),
    body(rrect(48, 84, 32, 36, (8, 8, 0, 0)), 's', form='plate', depth=0),
], p='red', s='sky')

item('dental-chair', CAT, 'dentist, appointment, dental clinic, treatment, checkup, seat', [
    body(rrect(22, 14, 22, 54, 10).rot(-14, 33, 41), 'p', form='plate', depth=0),
    body(rrect(30, 62, 74, 20, 10), 'p', form='plate'), body(rrect(88, 72, 34, 14, 7).rot(24, 92, 79), 'p', form='plate', depth=0),
    body(rrect(58, 82, 12, 26, 3), 's', form='cyl'), body(rrect(34, 104, 60, 12, 6), 's', form='plate'),
    stroke(Path([('M', 88, 14), ('L', 112, 14), ('L', 112, 46)]), 's', 5), body(circle(112, 50, 7), 'a', shine=False),
], p='teal', s='silver', a='yellow')
