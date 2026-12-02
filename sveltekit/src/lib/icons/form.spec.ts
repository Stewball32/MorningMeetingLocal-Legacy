import { describe, expect, it } from 'vitest';
import { ClientResponseError } from 'pocketbase';
import { changedFields } from '#lib/editor/form.ts';
import type { IconRecord } from '#lib/pb/types.ts';
import {
	emptyForm,
	FORM_FIELD_OF,
	fieldsFromForm,
	formFromIcon,
	iconWithName,
	isNameTaken,
	PICTURE_NEEDED,
	PICTURE_REQUIRED,
	PICTURE_RULES,
	picturePolicy,
	sameForm,
	tagChanges,
	takenMessage,
	validateForm
} from './form.ts';

const rocket = {
	id: 'mh7f9dlc7939t2o',
	collectionId: 'pbc_423132189',
	collectionName: 'icons',
	name: 'Rocket',
	image: 'icon1.png',
	for_guests: true,
	for_calendar: false
} as IconRecord;

const dog = { ...rocket, id: 'dog000000000001', name: 'Dog', image: 'dog.png' } as IconRecord;

describe('form values', () => {
	it('starts empty with every switch off and no tags, or with a preset', () => {
		expect(emptyForm()).toEqual({ name: '', tags: [], for_guests: false, for_calendar: false });
		expect(emptyForm({ for_calendar: true }).for_calendar).toBe(true);
	});

	it('reads an icon, with its tags (none before migration 11), each once', () => {
		expect(formFromIcon(rocket)).toEqual({
			name: 'Rocket',
			tags: [],
			for_guests: true,
			for_calendar: false
		});
		const tagged = { ...rocket, tags: ['tagsky000000001', 'tagwinter000001', 'tagsky000000001'] };
		expect(formFromIcon(tagged).tags).toEqual(['tagsky000000001', 'tagwinter000001']);
		// a copy: the form's changes never touch the record
		expect(formFromIcon(tagged).tags).not.toBe(tagged.tags);
	});

	it('trims the name when saving', () => {
		expect(fieldsFromForm({ ...formFromIcon(rocket), name: '  Big rocket ' })).toEqual({
			name: 'Big rocket',
			tags: [],
			for_guests: true,
			for_calendar: false
		});
	});

	it('sends the tags of a new icon only where PocketBase has them', () => {
		const values = { ...formFromIcon(rocket), tags: ['tagsky000000001'] };
		expect(fieldsFromForm(values).tags).toEqual(['tagsky000000001']);
		expect(fieldsFromForm(values, false)).toEqual({
			name: 'Rocket',
			for_guests: true,
			for_calendar: false
		});
		expect(FORM_FIELD_OF.tags).toBe('tags');
	});

	it('sends the tags added and taken off for an edit', () => {
		expect(tagChanges(['a', 'b'], ['b', 'c', 'd'])).toEqual({
			'tags+': ['c', 'd'],
			'tags-': ['a']
		});
		expect(tagChanges([], ['a'])).toEqual({ 'tags+': ['a'] });
		expect(tagChanges(['a'], [])).toEqual({ 'tags-': ['a'] });
		// the same tags in another order: nothing to send
		expect(tagChanges(['a', 'b'], ['b', 'a'])).toEqual({});
		expect(tagChanges(['a'], ['a', 'a', 'b', 'b'])).toEqual({ 'tags+': ['b'] });
	});

	it('sends nothing when only spaces changed', () => {
		const start = formFromIcon(rocket);
		const typed = { ...start, name: ' Rocket ' };
		expect(sameForm(typed, start)).toBe(true);
		expect(changedFields(fieldsFromForm(start), fieldsFromForm(typed))).toEqual({});
		expect(
			changedFields(fieldsFromForm(start), fieldsFromForm({ ...start, for_calendar: true }))
		).toEqual({ for_calendar: true });
	});

	it('tells a change in the tags, but not in their order', () => {
		const start = { ...formFromIcon(rocket), tags: ['a', 'b'] };
		expect(sameForm({ ...start, tags: ['b', 'a'] }, start)).toBe(true);
		expect(sameForm({ ...start, tags: ['a'] }, start)).toBe(false);
		expect(sameForm({ ...start, tags: ['a', 'c'] }, start)).toBe(false);
	});

	it('maps every PocketBase field to a form field', () => {
		for (const field of ['name', 'image', 'for_guests', 'for_calendar'])
			expect(FORM_FIELD_OF[field]).toBe(field);
		expect(Object.keys(FORM_FIELD_OF)).not.toContain('emoji');
	});
});

describe('iconWithName', () => {
	const icons = [rocket, dog];

	it('finds the icon with the same name, not counting upper and lower case', () => {
		expect(iconWithName('Dog', icons)).toBe(dog);
		expect(iconWithName('dog', icons)).toBe(dog);
		expect(iconWithName('DOG', icons)).toBe(dog);
		expect(iconWithName('rOcKeT', icons)).toBe(rocket);
	});

	it('does not count spaces around the name', () => {
		expect(iconWithName('  dog ', icons)).toBe(dog);
		expect(iconWithName('Dog', [{ ...dog, name: ' Dog  ' }])?.id).toBe(dog.id);
	});

	it('only takes the whole name', () => {
		expect(iconWithName('Dogs', icons)).toBeUndefined();
		expect(iconWithName('Do g', icons)).toBeUndefined();
		expect(iconWithName('Dog 2', icons)).toBeUndefined();
	});

	it('leaves out the icon being edited, and finds nothing for no name', () => {
		expect(iconWithName('dog', icons, dog.id)).toBeUndefined();
		expect(iconWithName('dog', icons, rocket.id)).toBe(dog);
		expect(iconWithName('   ', icons)).toBeUndefined();
		expect(iconWithName('Dog', [])).toBeUndefined();
	});

	it('says which name is taken, as saved', () => {
		expect(takenMessage('Dog')).toBe(
			"There's already an icon called “Dog”. Please choose another name."
		);
		expect(takenMessage(' Dog ')).toBe(takenMessage('Dog'));
	});
});

describe('validateForm', () => {
	const valid = { name: 'Rocket', tags: [], for_guests: false, for_calendar: true };

	it('accepts a new icon with a name and a picture', () => {
		expect(validateForm(valid, { hasPicture: true })).toEqual({});
		expect(validateForm({ ...valid, for_guests: true }, { hasPicture: true })).toEqual({});
	});

	it('needs a name', () => {
		expect(validateForm({ ...valid, name: '  ' }, { hasPicture: true })).toEqual({
			name: 'Please enter a name.'
		});
	});

	it('refuses a name another icon has, not counting case and spaces around it', () => {
		const icons = [dog];
		for (const name of ['Dog', 'dog', ' DOG ', '\tdOg'])
			expect(validateForm({ ...valid, name }, { hasPicture: true, icons }), name).toEqual({
				name: takenMessage('Dog')
			});
		expect(validateForm({ ...valid, name: 'Dog 2' }, { hasPicture: true, icons })).toEqual({});
	});

	it("lets an icon keep its own name, or change only the name's case", () => {
		const icons = [dog, rocket];
		const editing = dog;
		expect(validateForm({ ...valid, name: 'Dog' }, { editing, hasPicture: true, icons })).toEqual(
			{}
		);
		expect(validateForm({ ...valid, name: 'DOG' }, { editing, hasPicture: true, icons })).toEqual(
			{}
		);
		expect(
			validateForm({ ...valid, name: 'rocket' }, { editing, hasPicture: true, icons }).name
		).toBe(takenMessage('Rocket'));
	});

	it('needs a picture for a new icon', () => {
		expect(validateForm(valid, { hasPicture: false })).toEqual({ image: PICTURE_REQUIRED });
		// Guests on too: the same message (a new icon needs one either way).
		expect(validateForm({ ...valid, for_guests: true }, { hasPicture: false })).toEqual({
			image: PICTURE_REQUIRED
		});
		expect(PICTURE_REQUIRED).toBe(
			"Please choose a picture: it's what guests and the calendar show."
		);
	});

	it('lets an icon saved without a picture be renamed and saved as it is', () => {
		const old = { ...rocket, image: '', for_guests: false, for_calendar: true } as IconRecord;
		expect(
			validateForm({ ...valid, name: 'Old rocket' }, { editing: old, hasPicture: false })
		).toEqual({});
	});

	it('lets an icon saved for guests without a picture be renamed and saved as it is', () => {
		// e.g. one the icons migration renamed and warned about ("Dog 2", no picture)
		const old = { ...rocket, id: 'dog', image: '', for_guests: true } as IconRecord;
		const guests = { name: 'Puppy', tags: [], for_guests: true, for_calendar: false };
		expect(validateForm(guests, { editing: old, hasPicture: false, icons: [old] })).toEqual({});
		expect(
			validateForm({ ...guests, for_guests: false }, { editing: old, hasPicture: false })
		).toEqual({});
	});

	it('asks for a picture when Guests is turned on for an icon without one', () => {
		const old = { ...rocket, image: '', for_guests: false, for_calendar: true } as IconRecord;
		const guests = { ...valid, for_guests: true };
		expect(validateForm(guests, { editing: old, hasPicture: false })).toEqual({
			image: PICTURE_NEEDED
		});
		expect(validateForm(guests, { editing: old, hasPicture: true })).toEqual({});
	});

	it('asks for a picture when it is removed while Guests is on (guest buttons show it)', () => {
		const guests = { ...valid, for_guests: true };
		expect(validateForm(guests, { editing: rocket, hasPicture: false })).toEqual({
			image: PICTURE_NEEDED
		});
		expect(validateForm(guests, { editing: rocket, hasPicture: true })).toEqual({});
		// Guests off as well: nothing shows it to guests, so it may go.
		expect(validateForm(valid, { editing: rocket, hasPicture: false })).toEqual({});
	});

	it('lists the picture messages it gives', () => {
		expect(PICTURE_RULES).toEqual([PICTURE_REQUIRED, PICTURE_NEEDED]);
	});
});

describe('picturePolicy', () => {
	const old = { id: 'old', image: '' };
	it('needs a picture for a new icon, whatever its switches', () => {
		expect(picturePolicy({ for_guests: false })).toBe('required');
		expect(picturePolicy({ for_guests: true })).toBe('required');
	});

	it('needs one for guests when Guests is on, unless the icon was saved that way without one', () => {
		expect(picturePolicy({ for_guests: true }, rocket)).toBe('needed for guests');
		expect(picturePolicy({ for_guests: true }, { ...old, for_guests: false })).toBe(
			'needed for guests'
		);
		expect(picturePolicy({ for_guests: true }, { ...old, for_guests: true })).toBe('optional');
	});

	it('leaves it optional with Guests off', () => {
		expect(picturePolicy({ for_guests: false }, rocket)).toBe('optional');
		expect(picturePolicy({ for_guests: false }, { ...old, for_guests: true })).toBe('optional');
	});
});

describe('isNameTaken', () => {
	it("spots PocketBase's unique name error", () => {
		// What PocketBase 0.26 answers for a second "dog" (idx_icons_name, COLLATE NOCASE).
		const error = new ClientResponseError({
			status: 400,
			response: {
				message: 'Failed to create record.',
				data: { name: { code: 'validation_not_unique', message: 'Value must be unique.' } }
			}
		});
		expect(isNameTaken(error)).toBe(true);
	});

	it('ignores other errors', () => {
		const required = new ClientResponseError({
			status: 400,
			response: { data: { name: { code: 'validation_required', message: 'Cannot be blank.' } } }
		});
		const otherField = new ClientResponseError({
			status: 400,
			response: {
				data: { image: { code: 'validation_not_unique', message: 'Value must be unique.' } }
			}
		});
		expect(isNameTaken(required)).toBe(false);
		expect(isNameTaken(otherField)).toBe(false);
		expect(isNameTaken(new ClientResponseError({ status: 0 }))).toBe(false);
		expect(isNameTaken(new Error('nope'))).toBe(false);
	});
});
