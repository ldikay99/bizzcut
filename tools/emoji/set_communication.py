"""Chat, phone, mail and alerts."""
import math

from kit import (Path, arc, blob, body, capsule, circle, ellipse, fill, glyph, heart, item, line, poly, quad, rect, ring, rpoly, rrect,
                 stroke)

CAT = 'communication'


def bubble(x, y, w, h, tail='left', r=None):
    """A speech bubble with a tail at the bottom left (or right)."""
    r = r or min(w, h) * 0.32
    b = rrect(x, y, w, h, r)
    tx = x + w * 0.22 if tail == 'left' else x + w * 0.78
    t = rpoly([(tx - 10, y + h - 6), (tx + 12, y + h - 6), (tx - 14 if tail == 'left' else tx + 16, y + h + 18)], 3)
    return b, t


def bubble_parts(x, y, w, h, mat, tail='left'):
    b, t = bubble(x, y, w, h, tail)
    return [body(t, mat, form='flat', shade=False), body(b, mat, form='plate', depth=0)]


def phone(x=30, y=6, w=68, h=116, mat='p'):
    out = [body(rrect(x, y, w, h, 16), mat, form='plate'), fill(rrect(x + 6, y + 8, w - 12, h - 16, 10), 'k'),
           fill(rrect(x + w / 2 - 9, y + 12, 18, 5, 2.5), mat)]
    return out


def waves(cx, cy, mat, side=1):
    return [stroke(arc(cx, cy, r, -50 if side > 0 else 130, 50 if side > 0 else 230), mat, 6) for r in (14, 26)]


item('chat-bubble', CAT, 'message, comment, talk, chat, reply, text', [*bubble_parts(8, 14, 112, 80, 'p')], p='blue')

item('chat-typing', CAT, 'typing, writing, message, waiting, reply soon, dots', [
    *bubble_parts(8, 22, 112, 72, 'p'), *[body(circle(x, 58, 8), 'w', shine=False) for x in (38, 64, 90)],
], p='slate')

item('chat-heart', CAT, 'love message, like, reaction, dm, sweet, comment', [
    *bubble_parts(8, 14, 112, 84, 'p'), body(heart(64, 56, 46, 42), 's'),
], p='white', s='red')

item('conversation', CAT, 'chat, talk, discuss, support, dialogue, messages', [
    *bubble_parts(6, 8, 78, 56, 's'),
    body(rpoly([(92, 104), (110, 104), (114, 122)], 3), 'p', form='flat', shade=False), body(rrect(44, 52, 78, 56, 18), 'p', form='plate', depth=0),
    *[fill(circle(x, 80, 5.5), 'w') for x in (66, 83, 100)],
], p='blue', s='mint')

item('envelope', CAT, 'mail, email, letter, message, inbox, newsletter', [
    body(rrect(6, 24, 116, 80, 12), 'p', form='plate'),
    fill(rpoly([(6, 30), (64, 74), (122, 30), (122, 24), (6, 24)], 8), 'p-12', clip=rrect(6, 24, 116, 80, 12)),
    stroke(line((14, 34), (64, 70), (114, 34)), 's', 6),
], p='white', s='red')

item('mobile-phone', CAT, 'smartphone, phone, mobile, app, device, screen', [
    *phone(), fill(rrect(42, 30, 44, 10, 4), 's'), fill(rrect(42, 46, 30, 10, 4), 'w', o=0.75), fill(rrect(42, 62, 38, 10, 4), 's', o=0.8),
], p='slate', s='sky')

item('phone-call', CAT, 'call, phone, contact, ring, support, hotline', [
    body(Path([('M', 28, 14), ('C', 36, 10, 44, 14, 48, 22), ('L', 54, 36), ('C', 56, 42, 54, 46, 48, 50), ('L', 44, 53),
               ('C', 50, 68, 60, 78, 75, 84), ('L', 78, 80), ('C', 82, 74, 86, 72, 92, 74), ('L', 106, 80), ('C', 114, 84, 118, 92, 114, 100),
               ('L', 108, 110), ('C', 102, 118, 92, 120, 80, 116), ('C', 50, 106, 22, 78, 12, 48), ('C', 8, 36, 10, 26, 18, 20), ('Z',)]), 'p'),
    stroke(arc(80, 48, 18, -100, 0), 's', 6), stroke(arc(80, 48, 32, -100, 0), 's', 6),
], p='green', s='green')

item('megaphone', CAT, 'announcement, promote, marketing, shout, news, loud', [
    body(rrect(26, 80, 18, 34, 6).rot(-10, 35, 90), 's', form='plate', depth=0),
    body(rpoly([(14, 50), (78, 22), (78, 102), (14, 78)], 8), 'p', form='plate'),
    body(rrect(74, 14, 18, 96, 9), 'p-14', form='cyl'),
    body(rrect(6, 48, 16, 32, 6), 'p-20', form='flat'),
    stroke(line((102, 38), (116, 28)), 'a', 5), stroke(line((104, 62), (120, 62)), 'a', 5), stroke(line((102, 86), (116, 96)), 'a', 5),
], p='red', s='slate', a='orange')

item('bell', CAT, 'notification, alert, reminder, subscribe, ring, news', [
    body(Path([('M', 64, 12), ('C', 92, 12, 98, 36, 98, 58), ('C', 98, 80, 112, 88, 112, 96), ('L', 16, 96), ('C', 16, 88, 30, 80, 30, 58),
               ('C', 30, 36, 36, 12, 64, 12), ('Z',)]), 'p'),
    body(circle(64, 108, 11), 'p-10'), body(rrect(58, 4, 12, 12, 5), 'p-10', form='flat'), body(rrect(12, 90, 104, 12, 6), 'p-6', form='plate', depth=0),
], p='gold')

item('notification', CAT, 'new message, alert, badge, unread, update, ping', [
    body(Path([('M', 58, 18), ('C', 84, 18, 90, 40, 90, 60), ('C', 90, 80, 102, 88, 102, 96), ('L', 14, 96), ('C', 14, 88, 26, 80, 26, 60),
               ('C', 26, 40, 32, 18, 58, 18), ('Z',)]), 'p'),
    body(circle(58, 108, 10), 'p-10'), body(rrect(10, 90, 96, 12, 6), 'p-6', form='plate', depth=0),
    body(circle(98, 28, 22), 's'), *glyph(line((98, 18), (98, 32)), 'w', 6), fill(circle(98, 41, 3.5), 'w'),
], p='gold', s='red')

item('paper-plane', CAT, 'send, message, deliver, launch, email sent, go', [
    body(rpoly([(6, 60), (122, 10), (94, 110), (60, 82)], 5), 'p', form='plate', depth=0),
    fill(poly([(60, 82), (122, 10), (52, 108)]), 'p-22'),
    stroke(line((60, 82), (118, 14)), 'p-30', 3),
], p='sky')

item('at-sign', CAT, 'email, mention, contact, handle, username, address', [
    *glyph(circle(64, 64, 17), 'p', 12), *glyph(line((81, 46), (81, 70)), 'p', 12), *glyph(quad(81, 70, 86, 92, 103.8, 87), 'p', 12),
    *glyph(arc(64, 64, 46, 30, 335), 'p', 12),
], p='blue')

item('microphone', CAT, 'podcast, voice, record, speak, audio, interview', [
    stroke(arc(64, 58, 34, 10, 170), 's', 7), stroke(line((64, 92), (64, 112)), 's', 7), stroke(line((44, 116), (84, 116)), 's', 7),
    body(rrect(42, 6, 44, 74, 22), 'p', form='cyl'),
    *[stroke(line((48, y), (80, y)), 'p-30', 3) for y in (24, 34, 44)],
], p='slate', s='slate')

item('link', CAT, 'url, chain, connect, link in bio, share, website', [
    *glyph(rrect(10, 40, 62, 36, 18).rot(-40, 41, 58), 'p', 12), *glyph(rrect(56, 52, 62, 36, 18).rot(-40, 87, 70), 'p', 12),
], p='blue')

item('inbox', CAT, 'messages, mail, tray, received, leads, email', [
    body(rpoly([(24, 18), (104, 18), (122, 66), (122, 112), (6, 112), (6, 66)], 10), 'p', form='plate'),
    fill(rpoly([(14, 66), (44, 66), (52, 82), (76, 82), (84, 66), (114, 66), (114, 104), (14, 104)], 6), 'p-18'),
    stroke(line((40, 36), (88, 36)), 'w', 5, o=0.7), stroke(line((34, 50), (94, 50)), 'w', 5, o=0.7),
], p='teal')
