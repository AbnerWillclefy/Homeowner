// en-US is the source of truth for message keys.
//
// - Keys are stable identifiers, grouped by screen (home.*, health.*).
// - One whole sentence per key, so translators can reorder words freely.
// - Placeholders are written {name}; a plural is { one, other, many? } and
//   needs a {count} placeholder.
// - No markup and no literal braces inside a message.
// - The agreed pt-BR wording for domain terms is in docs/glossary-pt-BR.md.
import type { Message } from "../translate";

export const enUS = {
  "app.name": "Homeowner",
  "common.refreshing": "Refreshing",
  "app.chunkFailed": "This screen could not be loaded. Check your connection and try again.",
  "app.chunkRetry": "Try again",
  "health.unavailable":
    "Service status: unavailable. The service is up but cannot reach its database.",
  "health.unreachable":
    "Service status: unreachable. Check your connection and try again.",
  "health.retry": "Try again",
  "auth.checking": "Checking your sign-in...",

  // Navigation
  "nav.label": "Main",
  "nav.today": "Today",
  "nav.chores": "Chores",
  "nav.home": "Home",
  "nav.me": "Me",
  "me.heading": "Me",

  // Home
  "home.loading": "Loading your Home",
  "home.load.offline":
    "Homeowner cannot reach the service, so your Home could not be loaded. Check your connection and try again.",
  "home.load.error":
    "Something went wrong loading your Home. Try again in a moment.",
  "home.notSignedIn": "Your sign-in has ended. Sign in again to continue.",
  "home.retry": "Try again",
  "home.create.heading": "Create your Home",
  "home.create.submit": "Create Home",
  "home.create.recovered":
    "You already have a Home, so Homeowner loaded it instead. Check its settings below.",
  "home.settings.heading": "Your Home",
  "home.allocationTime.hint": "Every 15 minutes. Takes effect tomorrow; today's plan does not change.",
  "home.summary": "Plans are made at {time}, {zone} time.",
  "home.settings.undo.timezone": "Timezone changed.",
  "home.settings.undo.allocationTime": "Allocation time changed.",
  "home.settings.offline":
    "Homeowner cannot reach the service, so nothing changed. Check your connection and try again.",
  "home.settings.error": "Something went wrong and nothing changed. Try again in a moment.",
  "home.settings.sheet.close": "Close",
  "home.residents.label": "Residents · {count}",
  "home.group.home": "Home",
  "home.leave.caption": "You stop getting Tasks from here",
  "invite.row.caption": "A single-use link, good for 7 days",
  "home.settings.card.title": "Home settings",
  "home.settings.card.hint": "Planning time and time zone",
  "home.residents.heading": "Residents",
  "home.residents.you": "You",
  "home.residents.streak": { one: "{count} day", other: "{count} days" },
  "home.residents.doneToday": { one: "{count} done today", other: "{count} done today" },
  "home.residents.error": "Something went wrong loading the Residents. Try again in a moment.",
  "resident.heading": "Resident",
  "resident.loading": "Loading this Resident",
  "resident.back": "Your Home",
  "resident.streak": { one: "day Streak", other: "day Streak" },
  "resident.done30": { one: "Task done in 30 days", other: "Tasks done in 30 days" },
  "resident.recent.heading": "Done lately",
  "resident.day.today": "Today",
  "resident.day.yesterday": "Yesterday",
  "resident.completion.meta": "{category} · {time}",
  "resident.completion.metaWith": "{category} · {time} · with {name}",
  "resident.empty": "Nothing completed in the last 30 days.",
  "resident.notFound": "We could not find this Resident in your Home.",
  "resident.error": "Something went wrong loading this Resident. Try again in a moment.",
  "resident.offline": "Homeowner cannot reach the service. Check your connection and try again.",
  "home.timezone.label": "Timezone",
  "home.allocationTime.label": "Allocation time",
  "home.save.offline":
    "Homeowner cannot reach the service. What you typed is still here; check your connection and try again.",
  "home.save.error":
    "Something went wrong and nothing was saved. What you typed is still here; try again in a moment.",
  "home.leave.open": "Leave this Home",
  "home.leave.title": "Leave this Home?",
  "home.leave.removes":
    "Your Preferences and Restrictions for its Chores, and your places in its Day Plan, are removed.",
  "home.leave.stays":
    "Your Baseline and general Preferences and Restrictions come with you.",
  "home.leave.last":
    "If you are the last Resident, the Home and its Chores are deleted for good.",
  "home.leave.cancel": "Cancel",
  "home.leave.confirm": "Leave Home",
  "home.leave.offline":
    "Homeowner cannot reach the service, so you have not left. Check your connection and try again.",
  "home.leave.error":
    "Something went wrong and you have not left. Try again in a moment.",
  "home.invalid.summary": "Some details need fixing. Check the fields below.",
  "home.field.timezone.required": "Choose a timezone.",
  "home.field.timezone.unknown":
    "That timezone is not recognised. Choose one from the list.",
  "home.field.allocationTime.required": "Choose an Allocation time.",
  "home.field.allocationTime.invalid":
    "That is not a valid time. Choose one from the list.",
  "home.field.allocationTime.not_quarter_hour":
    "The Allocation time must be on a quarter hour: :00, :15, :30 or :45.",
  "home.field.unknown": "This value is not accepted. Check it and try again.",

  // Reminders
  "reminders.on": "Reminders are on for this device.",
  "reminders.enable": "Enable reminders",
  "reminders.problem.denied":
    "Notifications are blocked for Homeowner. Allow them in your phone's Settings, under Notifications.",
  "reminders.problem.dismissed":
    "You closed the permission question. Tap the button to try again.",
  "reminders.problem.notConfigured":
    "Reminders are not set up on the service yet. Try again later.",
  "reminders.problem.notSignedIn":
    "You are not signed in any more. Sign in again, then turn on reminders.",
  "reminders.problem.error":
    "Something went wrong turning on reminders. Check your connection and try again.",
  "reminders.problem.browserRegister":
    "This browser could not register with its notification service. Use Chrome and make sure Google Play services is up to date.",
  "reminders.problem.browserNotAllowed":
    "Notifications are not allowed for this app. Check Settings, Apps, Homeowner, Notifications.",
  "reminders.problem.browserRefused":
    "Your browser refused to turn on reminders ({name}).",

  // iPhone install steps
  "install.heading": "Add Homeowner to your Home Screen",
  "install.step1": "Open this page in Safari (not inside another app).",
  "install.step2":
    "Tap the Share button, the square with an arrow, at the bottom of the screen.",
  "install.step3": "Scroll down and tap Add to Home Screen, then tap Add.",
  "install.step4":
    "Close Safari and open Homeowner from its new icon on your Home Screen.",

  // Profile
  "profile.loading": "Loading your details",
  "profile.offline":
    "Could not reach the service, so your details are not shown. Check your connection and try again.",
  "profile.error":
    "Something went wrong loading your details. Try again in a moment.",
  "profile.notSignedIn":
    "You are not signed in any more. Sign in again to see your details.",
  "profile.retry": "Try again",
  "profile.saved": "Saved.",
  "profile.saveFailed":
    "Could not save your change, so it was undone. Check your connection and try again.",
  "profile.saveFailed.notSignedIn":
    "You are not signed in any more, so your change was undone. Sign in again.",
  "me.completions.heading": "My Completions",
  "me.completions.empty": "When you complete a Task, it shows up here.",
  "me.completions.error": "Could not load your Completions. Try again in a moment.",
  "me.completions.loading": "Loading your Completions",
  "completion.changeTime": "Change time",
  "completion.changeTime.for": "Change time: {chore}",
  "completion.changeTime.label": "Completed at",
  "completion.changeTime.hint": "Pick a time in the last 30 days. The day it counts for is set when you save.",
  "completion.changeTime.save": "Save",
  "completion.changeTime.in_future": "That time has not come yet. Pick one that has already passed.",
  "completion.changeTime.too_old": "Only the last 30 days can be changed. Pick a more recent day.",
  "completion.changeTime.before_task": "That is before this Task started. Pick a later time.",
  "completion.changeTime.invalid": "That time is not complete. Pick the date and the time.",
  "completion.changeTime.not_yours": "Only the people who did this Task can change its time.",
  "completion.changeTime.notFound": "This Completion is no longer here. Open the screen again to see it up to date.",
  "completion.changeTime.offline": "No connection right now. Check it and try again.",
  "completion.changeTime.error": "Could not save the time. Try again in a moment.",
  "me.header.loadFailed": "Could not load your name.",
  "me.header.link": "Edit name and photo",
  "me.header.retry": "Try again",
  "me.edit.heading": "Name and photo",
  "me.edit.back": "Me",
  "me.edit.nameLabel": "Name",
  "me.edit.nameHint": "Your housemates see this name. Leave it empty and the start of your email is used.",
  "me.edit.counter": "{count}/{max}",
  "me.edit.save": "Save",
  "profile.name.tooLong": "A name can have at most {max} characters. Shorten it and save again.",
  "profile.name.invalid": "This name has characters that are not allowed. Remove them and save again.",
  "profile.name.offline": "Could not reach the service, so your name was not saved. Check your connection and try again.",
  "profile.name.error": "Something went wrong saving your name. Try again in a moment.",
  "profile.name.notSignedIn": "You are not signed in any more. Sign in again to save your name.",
  "me.photo.label": "Photo",
  "me.photo.choose": "Choose photo",
  "me.photo.another": "Choose another",
  "me.photo.save": "Save photo",
  "me.photo.retry": "Try again",
  "me.photo.remove": "Remove photo",
  "me.photo.preparing": "Preparing your photo...",
  "me.photo.previewCaption": "This is how it will look",
  "me.photo.hint": "Your housemates see it. It is cropped to a square, and nothing is sent until you save.",
  "profile.photo.unreadable": "We could not read this file. Choose a photo in JPEG, PNG or WebP.",
  "profile.photo.unprepared": "We could not prepare this photo. Try another one.",
  "profile.photo.off": "Photos are not available right now. Try again later.",
  "profile.photo.offline": "Could not reach the service, so the photo was not saved. Check your connection and try again.",
  "profile.photo.error": "The photo was not saved and your current photo is unchanged. Try again.",
  "profile.photo.removeError": "The photo was not removed. Try again.",
  "profile.photo.notSignedIn": "You are not signed in any more. Sign in again to change your photo.",
  "profile.baseline.heading": "Baseline",
  "profile.baseline.hint": "How much you usually get done each day. Your Check-in adjusts only that day.",
  "profile.baseline.level.low": "Low",
  "profile.baseline.level.normal": "Normal",
  "profile.baseline.level.high": "High",
  "profile.preferences.heading": "Preferences",
  "profile.preferences.hint": "Work you like is planned for you more often. Essential work still comes first.",
  "profile.preference.like": "Like",
  "profile.preference.neutral": "Neutral",
  "profile.preference.dislike": "Dislike",
  "profile.restrictions.heading": "Restrictions",
  "profile.restrictions.hint": "The plan never gives you a Chore that needs this. For one day only, use the Check-in.",
  "profile.restriction.added": "Restriction added. Responsibilities it removed do not come back.",
  "section.withCount": "{title} · {count}",
  "me.group.plan": "How the plan knows you",
  "me.group.history": "History",
  "me.group.app": "App",
  "me.sheet.close": "Close",
  "me.account.title": "Account",
  "me.account.caption": "Email and sign out",
  "me.restrictions.none": "None",
  "me.restrictions.count": { one: "{count} restriction", other: "{count} restrictions" },
  "me.restrictions.demandedBy": { one: "{count} Chore needs this", other: "{count} Chores need this" },
  "me.restrictions.demandedByNone": "No Chore needs this",
  "me.baseline.everyDay": "{level} every day",
  "me.baseline.onDays": "{level} on {days}",
  "me.baseline.varies": "Varies by day",
  "me.baseline.unset": { one: "{count} day to set", other: "{count} days to set" },
  "me.baseline.saveNote": "Each choice is saved at once.",
  "me.preferences.likes": "Likes {list}",
  "me.preferences.dislikes": "Dislikes {list}",
  "me.preferences.none": "None yet",
  "me.preferences.more": "{count} more",
  "weekday.plural.monday": "Mondays",
  "weekday.plural.tuesday": "Tuesdays",
  "weekday.plural.wednesday": "Wednesdays",
  "weekday.plural.thursday": "Thursdays",
  "weekday.plural.friday": "Fridays",
  "weekday.plural.saturday": "Saturdays",
  "weekday.plural.sunday": "Sundays",
  "me.completions.count": { one: "{count} in the last 30 days", other: "{count} in the last 30 days" },
  "me.completions.none": "Nothing in the last 30 days",
  "me.account.signedInAs": "Signed in as",
  "me.account.keep": "Your data stays saved. Sign in again with the same email.",
  "me.reminders.title": "Reminders",
  "me.reminders.on": "On, at {time}",
  "me.reminders.onNoTime": "On",
  "me.reminders.off": "Off",
  "me.reminders.needsInstall": "Install the app to turn on",
  "me.reminders.unsupported": "Not available on this device",
  "category.kitchen": "Kitchen",
  "category.bathroom": "Bathroom",
  "category.bedroom": "Bedroom",
  "category.living_room": "Living room",
  "category.laundry": "Laundry",
  "category.floors": "Floors",
  "category.trash": "Trash",
  "category.outdoor": "Outdoor",
  "category.pets": "Pets",
  "category.other": "Other",
  "demand.heavy_lifting": "Heavy lifting",
  "demand.bending": "Bending",
  "demand.heights": "Heights",
  "demand.strong_chemicals": "Strong chemicals",

  "importance.essential": "Essential",
  "importance.normal": "Normal",
  "importance.nice_to_have": "Nice to have",

  // Chores
  "chores.heading": "Chores",
  "chores.count": {
    one: "{count} Chore in your Home",
    other: "{count} Chores in your Home",
  },
  "chores.loading": "Loading your Chores",
  "chores.load.offline":
    "Your Chores could not be loaded because Homeowner cannot reach the service. Check your connection and try again.",
  "chores.load.error":
    "Something went wrong loading your Chores. Try again in a moment.",
  "chores.notSignedIn": "Your sign-in has ended. Sign in again to continue.",
  "chores.retry": "Try again",
  "chores.add": "Add a Chore",
  "chores.menu.new": "New Chore",
  "chores.menu.catalog": "From the Catalog",
  "chores.search.label": "Search Chores",
  "chores.search.clear": "Clear the search",
  "chores.filter.label": "Filter by Category",
  "chores.filter.all": "All",
  "chores.empty.subtitle": "No Chores yet",
  "chores.empty.title": "What needs doing in your Home?",
  "chores.empty.message":
    "Each Chore becomes Tasks in the day's plan, shared by each Resident's energy. Answer 3 questions and we suggest a list for you to review.",
  "chores.empty.suggest": "Suggest Chores",
  "chores.empty.scratch": "Start from scratch",
  "chores.noResults.title": "No Chores found",
  "chores.noResults.message": "Try another name or another Category.",
  "chores.noResults.clear": "Clear filters",
  "chores.sheet.close": "Close",
  "chores.form.delete": "Delete Chore",
  "chores.form.menu": "More actions",
  "chores.form.more": "More options",
  "chores.undo.delete": "{name} deleted. Its Tasks leave today's plan.",
  "effort.level.very_light": "Very light",
  "effort.level.light": "Light",
  "effort.level.medium": "Medium",
  "effort.level.heavy": "Heavy",
  "effort.level.very_heavy": "Very heavy",
  "chores.item.effort": "Effort: {level}",
  "chores.item.people.one": "1 person",
  "chores.item.people.two": "2 people",
  "chores.item.once": "One-off",
  "chores.item.daily": "Every day",
  "chores.item.every": "Every {days} days",
  "chores.interval.weekly": "Weekly",
  "chores.interval.every_2_weeks": "Every 2 weeks",
  "chores.interval.monthly": "Monthly",
  "chores.item.weekdays": "Only on {days}",
  "chores.item.buildsUp": "Builds up while undone",
  "chores.item.edit.label": "Edit {name}",
  "chores.delete.offline":
    "The Chore was not deleted because Homeowner cannot reach the service. Check your connection and try again.",
  "chores.delete.error":
    "Something went wrong and the Chore was not deleted. Try again in a moment.",
  "chores.delete.notSignedIn":
    "Your sign-in has ended, so the Chore was not deleted. Sign in again to continue.",
  "chores.form.create.heading": "Add a Chore",
  "chores.form.edit.heading": "Edit Chore",
  "chores.form.name.label": "Name",
  "chores.form.category.label": "Category",
  "chores.form.category.placeholder": "Choose a Category",
  "chores.form.responsible.label": "Responsible",
  "chores.form.responsible.nobody": "Nobody",
  "chores.form.responsible.someone": "Someone",
  "chores.form.responsible.hint":
    "Any Resident can still pick it up, complete it or swap it.",
  "chores.form.responsible.restricted.demands":
    "{name} has a Restriction on: {demands}. Pick someone else, or Nobody.",
  "chores.form.responsible.restricted.chore":
    "{name} has a Restriction on this Chore. Pick someone else, or Nobody.",
  "chores.form.responsible.unknown":
    "That Resident is no longer in the Home. The list is updated; pick someone else.",
  "chores.item.responsible": "Responsible: {name}",
  "chores.form.demands.legend": "Demands",
  "chores.form.baseEffort.legend": "Effort",
  "chores.form.importance.legend": "Importance",
  "chores.form.people.legend": "People it takes",
  "chores.form.people.one": "One person",
  "chores.form.people.two": "Two people",
  "chores.form.suggestion": "A Chore this draining is easier shared.",
  "chores.form.suggestion.action": "Make it two-person",
  "chores.form.intervalDays.label": "Repeat every (days)",
  "chores.form.intervalDays.less": "Fewer days",
  "chores.form.intervalDays.more": "More days",
  "chores.form.allowedWeekdays.legend": "Only on these days",
  "chores.form.buildsUp.label": "Builds up while undone",
  "chores.form.submit.create": "Add Chore",
  "chores.form.submit.save": "Save",
  "chores.form.cancel": "Cancel",
  "chores.form.saved": "The Chore is saved.",
  "chores.form.invalid.summary":
    "Some details need fixing. Check the fields below.",
  "chores.form.save.offline":
    "The Chore was not saved because Homeowner cannot reach the service. What you typed is still here; check your connection and try again.",
  "chores.form.save.error":
    "Something went wrong and the Chore was not saved. What you typed is still here; try again in a moment.",
  "chores.form.save.notSignedIn":
    "Your sign-in has ended, so the Chore was not saved. Sign in again to continue.",
  "chores.form.save.gone":
    "This Chore no longer exists, perhaps because another Resident deleted it.",
  "chores.field.name.required": "Give the Chore a name.",
  "chores.field.name.too_long":
    "That name is too long. Use 100 characters or fewer.",
  "chores.field.category.required": "Choose a Category.",
  "chores.field.category.unknown":
    "That Category is not recognised. Choose one from the list.",
  "chores.field.importance.required": "Choose an Importance.",
  "chores.field.importance.unknown":
    "That Importance is not recognised. Choose one from the list.",
  "chores.field.demands.unknown":
    "One of the Demands is not recognised. Untick it and try again.",
  "chores.field.baseEffort.required": "Choose an Effort level.",
  "chores.field.baseEffort.invalid": "Choose one of the Effort levels.",
  "chores.field.baseEffort.out_of_range": "Choose one of the Effort levels.",
  "chores.field.people.required": "Choose one or two people.",
  "chores.field.people.invalid": "People must be 1 or 2.",
  "chores.field.people.out_of_range": "A Chore takes one or two people.",
  "chores.field.intervalDays.required":
    "Enter how many days, or leave it blank for a one-off Chore.",
  "chores.field.intervalDays.invalid":
    "Enter a whole number of days, or leave it blank for a one-off Chore.",
  "chores.field.intervalDays.out_of_range":
    "Repeat every 1 to 365 days, or leave it blank for a one-off Chore.",
  "chores.field.allowedWeekdays.invalid":
    "One of the days is not valid. Untick it and try again.",
  "chores.field.allowedWeekdays.out_of_range":
    "One of the days is not valid. Untick it and try again.",
  "chores.field.unknown": "This value is not accepted. Check it and try again.",

  // Today (the Day Plan)
  "dayplan.loading": "Loading today's plan",
  "dayplan.load.offline":
    "Today's plan could not be loaded because Homeowner cannot reach the service. Check your connection and try again.",
  "dayplan.load.error":
    "Something went wrong loading today's plan. Try again in a moment.",
  "dayplan.notSignedIn": "Your sign-in has ended. Sign in again to continue.",
  "dayplan.retry": "Try again",
  "dayplan.notPlanned": "Today's plan is made at {time}.",
  "dayplan.rejected":
    "Today's plan could not be used, so no Tasks were given today.",
  "dayplan.mine.empty": "Nothing for you today. Enjoy the day.",
  "dayplan.mine.empty.noBaseline":
    "No Baseline for today, so no Tasks for you.",
  "dayplan.mine.empty.noBaseline.link": "Set your Baseline",
  "dayplan.mine.heading": "Your Tasks",
  "dayplan.others.heading": "From others",
  "dayplan.others.progress": {
    one: "{name} · {done} of {total} done",
    other: "{name} · {done} of {total} done",
  },
  "dayplan.others.progress.all": { one: "{done} of {total} done", other: "{done} of {total} done" },
  "dayplan.others.row.done": "{category} · {name} · done {time}",
  "dayplan.others.row.committed": "{category} · {name} · taken",
  "dayplan.others.row.proposed": "{category} · {name} · proposed",
  "dayplan.others.someone": "A housemate",
  "dayplan.summary.source.llm": "Written by the assistant",
  "dayplan.summary.source.template": "Standard summary of today's reasons",
  "dayplan.pool.heading": "Still to do",
  "dayplan.pool.caption": "Nobody took them",
  "dayplan.pool.caption.done": "If you have Energy left",
  "dayplan.pool.dueToday": "due today",
  "dayplan.pool.empty": "No other open Tasks. Everything is planned or done.",
  "dayplan.task.effort": "Effort: {level}",
  "dayplan.task.effort.grown": "Effort: {level}, usually {base}",
  "dayplan.task.due": "Due {date}",
  "dayplan.task.dueToday": "Due today",
  "dayplan.task.duePast": "Was due {date}",
  "dayplan.assigned.reason.deadline_today": "It is due today.",
  "dayplan.assigned.reason.importance": "It matters most.",
  "dayplan.assigned.reason.lateness": "It has waited the longest.",
  "dayplan.assigned.reason.fits_energy": "It fits your Energy.",
  "dayplan.pool.reason.no_energy_left": "No one has enough Energy left today.",
  "dayplan.pool.reason.restricted_for_all":
    "No one can do it: every Resident has a Restriction on it.",
  "dayplan.pool.reason.weekday_not_allowed":
    "It is not allowed on this day of the week.",
  "dayplan.pool.reason.two_person_deferred":
    "It needs two people, and they were not both free today.",
  "dayplan.pool.reason.invalid_effort":
    "Its Effort is not valid, so it was left out. Edit the Chore to fix it.",
  "dayplan.pool.reason.added_after_plan":
    "It was added after today's plan was made.",
  "dayplan.mine.empty.drained":
    "You checked in as Drained, so no Tasks today. Rest up.",
  "dayplan.pool.reason.refused": "It was refused, so it is back in the pool.",
  "dayplan.pool.reason.waiting_for_responsible": "Waiting for {name}.",
  "dayplan.pool.reason.waiting_for_responsible.you": "Waiting for you.",
  "dayplan.pool.reason.waiting_for_responsible.unknown": "Waiting for the responsible person.",
  "dayplan.assigned.reason.taken": "You took it from the pool.",
  "dayplan.assigned.reason.liked": "You like this one.",
  "dayplan.assigned.reason.spared_dislike": "Spared a Chore you dislike.",
  "dayplan.assigned.reason.turn_taking": "It is your turn.",
  "dayplan.assigned.reason.swapped": "It came from a Swap.",
  "dayplan.action.accept": "Accept",
  "dayplan.action.accept.named": "Accept {task}",
  "dayplan.action.acceptAll": {
    one: "Accept {count} Task",
    other: "Accept all {count} Tasks",
  },
  "dayplan.action.acceptAll.short": "Accept all",
  "dayplan.action.refuse": "Refuse",
  "dayplan.action.refuse.named": "Refuse {task}",
  "dayplan.action.take": "Take",
  "dayplan.action.take.named": "Take {task}",
  "dayplan.action.done": "Done",
  "dayplan.action.done.named": "Done with {task}",
  "dayplan.task.committed": "Committed",
  "dayplan.task.menu": "More actions, {task}",
  "dayplan.task.sheet.close": "Close",
  "dayplan.task.sheet.state.proposed": "proposed for you",
  "dayplan.task.sheet.state.committed": "taken by you",
  "dayplan.task.sheet.state.other": "another Resident's",
  "dayplan.task.sheet.state.pool": "still to do",
  "dayplan.task.sheet.why": "Why today, for you",
  "dayplan.task.sheet.why.other": "Why today",
  "dayplan.task.sheet.demands.none": "None",
  "dayplan.task.sheet.row.effort": "Effort",
  "dayplan.task.sheet.row.due": "Due",
  "dayplan.task.sheet.row.importance": "Importance",
  "dayplan.task.sheet.row.last": "Last time",
  "dayplan.task.sheet.row.demands": "Demands",
  "dayplan.task.sheet.row.people": "People",
  "dayplan.task.sheet.last": "{when}, {name}",
  "dayplan.task.sheet.last.today": "Today",
  "dayplan.task.sheet.last.yesterday": "Yesterday",
  "dayplan.task.sheet.edit": "Edit the Chore",
  "dayplan.swap.sheet.title": "Offer a swap",
  "dayplan.swap.sheet.subtitle.one": "The swap only happens if {name} accepts.",
  "dayplan.swap.sheet.subtitle": "The swap only happens if the other person accepts.",
  "dayplan.swap.sheet.give": "You give",
  "dayplan.swap.sheet.inReturn": "In return for",
  "dayplan.swap.sheet.group": "Tasks to ask for",
  "dayplan.swap.sheet.hint": "{category} · {effort} · taken by {name}",
  "dayplan.swap.sheet.caption.one": "Only {name}'s Tasks not done yet show.",
  "dayplan.swap.sheet.caption": "Only Tasks not done yet show.",
  "dayplan.swap.sheet.send": "Send offer",
  "dayplan.undo.refuse": "Task refused.",
  "dayplan.undo.done": "Task done.",
  "completion.changeTime.undo.title": "Time changed for {chore}.",
  "dayplan.task.with": "With {name}",
  "dayplan.task.withYou": "With you",
  "dayplan.task.withSomeone": "With a housemate",
  "dayplan.task.suggestTwoPerson": "This keeps growing. Make it two-person?",
  "dayplan.task.suggestTwoPerson.action": "Make it two-person",
  "dayplan.task.suggestTwoPerson.action.named": "Make {task} two-person",
  "dayplan.done.heading": "Done today",
  "dayplan.done.at": "Done at {time}",
  "dayplan.done.row": "{category} · {time}",
  "dayplan.done.undo.named": "Undo finishing {task}",
  "dayplan.allDone.title": "All done for today",
  "dayplan.allDone.text": "The rest is for whoever has the Energy, or for tomorrow. Resting counts too.",
  "dayplan.action.failed.offline":
    "You seem to be offline, so that did not go through. Check your connection and try again.",
  "dayplan.action.failed.error":
    "Something went wrong and that did not go through. Try again in a moment.",
  "dayplan.conflict.already_done":
    "That Task was already done. It is in Done today now.",
  "dayplan.conflict.not_proposed":
    "That Task changed since you looked. Your list is up to date.",
  "dayplan.conflict.already_committed":
    "That Task changed since you looked. Your list is up to date.",
  "dayplan.conflict.not_in_pool":
    "Someone else already has that Task. Your list is up to date.",
  "dayplan.conflict.not_yours":
    "Someone else has that Task. Your list is up to date.",
  "dayplan.conflict.no_plan_today": "There is no plan for today yet.",
  "dayplan.conflict.two_person_task":
    "That Task needs two people, which is not available yet.",
  "dayplan.conflict.restricted":
    "You have a Restriction on that Task, so it is not for you today.",
  "dayplan.conflict.drained":
    "You checked in Drained today, so rest: this can wait.",
  "dayplan.conflict.unknown":
    "The plan changed since you looked. Your list is up to date.",
  "dayplan.swap.incoming.heading": "Offers to you",
  "dayplan.swap.outgoing.heading": "Your offers",
  "dayplan.swap.gives": "Gives",
  "dayplan.swap.wants": "Wants",
  "dayplan.swap.youGive": "You give",
  "dayplan.swap.youGet": "You get",
  "dayplan.swap.decline": "Decline",
  "dayplan.swap.cancel": "Cancel",
  "dayplan.swap.accept.named": "Accept swap: {give} for {want}",
  "dayplan.swap.decline.named": "Decline swap: {give} for {want}",
  "dayplan.swap.cancel.named": "Cancel swap: {give} for {want}",
  "dayplan.swap.hint": "If it is accepted, “{task}” becomes yours, already accepted, and counts towards your Streak.",
  "dayplan.swap.conflict.not_yours": "That Task is no longer yours. Your list is up to date.",
  "dayplan.swap.conflict.not_held_by_other": "That Task has moved to someone else. Your list is up to date.",
  "dayplan.swap.conflict.already_done": "That Task is already done. Your list is up to date.",
  "dayplan.swap.conflict.two_person_task": "A Task for two people cannot be swapped.",
  "dayplan.swap.conflict.no_plan_today": "There is no plan for today yet, so no Swaps.",
  "dayplan.swap.conflict.restricted": "This Swap does not fit today's Restrictions.",
  "dayplan.swap.conflict.recipient_drained": "This Swap can wait for another day.",
  "dayplan.swap.conflict.swap_pending": "That Swap is already offered.",
  "dayplan.swap.conflict.swap_not_found": "That Swap is no longer available. Your list is up to date.",
  "dayplan.swap.conflict.swap_closed": "That Swap was already answered. Your list is up to date.",
  "dayplan.swap.conflict.swap_stale": "The Tasks changed, so that Swap no longer applies. Your list is up to date.",

  // The start choice, at the end of both onboarding flows
  "startChoice.heading": "When do you want your Tasks?",
  "startChoice.explain": "Every day's plan comes out at {time}. You can get today's Tasks now.",
  "startChoice.now.button": "Get my tasks right away",
  "startChoice.tomorrow.button": "Start tomorrow",
  "startChoice.planning": "Planning your Tasks...",
  "startChoice.retry": "Try again",
  "startChoice.failed.offline":
    "You seem to be offline, so your Tasks were not planned. Check your connection and try again.",
  "startChoice.failed.error":
    "Something went wrong planning your Tasks. Try again in a moment.",
  "startChoice.done.tasks": "Your Tasks for today are ready.",
  "startChoice.done.noEnergy":
    "Your Energy today is 0, so you have no Tasks. Set your Baseline on the Me tab.",
  "startChoice.done.nothing":
    "No open Tasks are left for you today. Enjoy the day.",
  "startChoice.done.close": "Got it",

  // Streak
  "streak.button": {
    one: "Streak: {count} day",
    other: "Streak: {count} days",
  },
  "streak.button.zero": "Streak: 0 days",
  "streak.button.paused": {
    one: "Streak paused: {count} day",
    other: "Streak paused: {count} days",
  },
  "streak.dialog.title": "Your Streak",
  "streak.value": {
    one: "{count} day",
    other: "{count} days",
  },
  "streak.value.zero": "0 days",
  "streak.next": "Finish a Task today to reach {next}.",
  "streak.week.today": "today",
  "streak.week.label": {
    one: "Last 7 days: {count} with a Completion",
    other: "Last 7 days: {count} with a Completion",
  },
  "streak.week.label.open": {
    one: "Last 7 days: {count} with a Completion, today still open",
    other: "Last 7 days: {count} with a Completion, today still open",
  },
  "streak.rule.grow": "Finishing one Task in a day grows it.",
  "streak.rule.pause": "A day with nothing taken on, or a Drained day, pauses it.",
  "streak.rule.break": "Taking on Tasks and finishing none breaks it.",
  "streak.rule.refuse": "Refusing or ignoring a proposed Task never breaks it.",
  "streak.close": "Close",
  "streak.empty": "Finish a Task to start one",
  "streak.todayCounts": "Today counts",

  // Check-in
  "checkin.heading": "Today's Check-in",
  "checkin.load.offline":
    "Your Check-in could not be loaded because Homeowner cannot reach the service. Check your connection and try again.",
  "checkin.load.error":
    "Something went wrong loading your Check-in. Try again in a moment.",
  "checkin.notSignedIn": "Your sign-in has ended. Sign in again to continue.",
  "checkin.level.legend": "How is your Energy today?",
  "checkin.level.drained": "Drained",
  "checkin.level.drained.hint": "No Tasks today. The Streak pauses.",
  "checkin.level.low": "Low",
  "checkin.level.low.hint": "Half your Baseline",
  "checkin.level.normal": "Normal",
  "checkin.level.normal.hint": "Your Baseline",
  "checkin.level.energized": "Energized",
  "checkin.level.energized.hint": "A bit more than normal",
  "checkin.level.required": "Choose how your Energy is today, then save.",
  "checkin.restrictions.legend": "Only today, avoid",
  "checkin.submit": "Save Check-in",
  "checkin.subtitle": "Changes only today's plan.",
  "checkin.restrictions.hint": "For good? Use Restrictions, on the Me tab.",
  "checkin.close": "Close",
  "checkin.saved": "Check-in saved",
  "checkin.save.offline":
    "Your Check-in was not saved because Homeowner cannot reach the service. Check your connection and try again.",
  "checkin.save.error":
    "Something went wrong saving your Check-in. Try again in a moment.",
  "checkin.save.invalid":
    "Homeowner did not accept that Check-in. Choose again and try once more.",
  // Today's hero card
  "today.hero.label": "Your day",
  "today.hero.progress": { one: "{done} of {total} done", other: "{done} of {total} done" },
  "today.hero.question": "How is your Energy today?",
  "today.hero.plan.drained": "The {time} plan, made for a rest day.",
  "today.hero.plan.low": "The {time} plan, made for low Energy.",
  "today.hero.plan.normal": "The {time} plan, made for normal Energy.",
  "today.hero.plan.energized": "The {time} plan, made for high Energy.",
  "today.hero.streakGrew": { one: "Your Streak went up to {count} day.", other: "Your Streak went up to {count} days." },
  "today.greeting.morning": "Good morning, {name}",
  "today.greeting.afternoon": "Good afternoon, {name}",
  "today.greeting.evening": "Good evening, {name}",
  "today.meanwhile.heading": "Meanwhile",
  "today.meanwhile.checkedIn": "{name} has checked in",
  "today.meanwhile.tasks": { one: "{count} Task for today", other: "{count} Tasks for today" },
  "today.offline.banner": "No connection. Showing the {time} plan.",
  "today.offline.actions": "No connection, the actions return when the internet does.",
  "today.hero.hint": "Your {time} plan adjusts to your answer.",
  "today.hero.restrictions": "Any Restriction just for today?",
  "today.hero.energy": "Energy: {level}. Change",
  "today.hero.energy.offline": "Energy: {level}",
  "today.hero.unavailable": "Energy unavailable.",
  "today.hero.retry": "Try again",

  // Sign up
  "signUp.heading": "Create account",
  "signUp.hint": "A login of your own. Whoever lives with you makes theirs.",
  "signUp.emailLabel": "Email",
  "signUp.passwordLabel": "Password",
  "signUp.submit": "Create account",

  // Sign in
  "signIn.heading": "Sign in",
  "signIn.hint": "Share the household chores with your Home, fairly.",
  "signIn.confirmedNotice": "Your email is confirmed. Sign in to start.",
  "signIn.forgotPassword": "Forgot password",
  "signIn.passwordChangedNotice": "Password changed. Sign in with your new password.",
  "signIn.emailLabel": "Email",
  "signIn.passwordLabel": "Password",
  "signIn.submit": "Sign in",
  "signIn.newHere": "First time here?",
  "signIn.newHereAction": "Create account",

  // Confirm email
  "confirm.heading": "Check your email",
  "confirm.intro": "We sent a 6-digit code to {email}.",
  "confirm.codeLabel": "Code",
  "confirm.submit": "Confirm",
  "confirm.resend": "Send another code",
  "confirm.resent": "A new code is on its way. Use the latest email.",

  // Forgot password
  "forgot.heading": "Forgot password",
  "forgot.intro": "Enter the email you sign in with and we will send you a code.",
  "forgot.subtitle": "We emailed a code so you can make a new password.",
  "forgot.step.email": "Email",
  "forgot.step.code": "New password",
  "forgot.progress": "Step {step} of {total}",
  "forgot.send": "Send code",
  "forgot.sent": "Code sent to {email}.",
  "forgot.newPasswordLabel": "New password",
  "forgot.weakPassword": "Use {rules}",
  "forgot.submit": "Save new password",
  "forgot.startAgain": "Start again",
  "forgot.failure.expiredCode": "That code has expired. Choose Start again to get a new one.",

  // Signed in
  "signedIn.emailFallback": "your email",
  "signedIn.offline":
    "Cannot reach the service. This is the last sign-in this device remembers.",
  "signedIn.signOut": "Sign out",

  // Shared by the auth screens
  "auth.showPassword": "Show password",

  "auth.failure.alreadyRegistered":
    "That email is already signed up. Sign in instead, or confirm it if you never entered the code.",
  "auth.failure.invalidPassword":
    "That password is not strong enough. Choose a different password. {rules}",
  "auth.failure.invalidInput":
    "Check the email and the details you typed, then try again.",
  "auth.failure.wrongCode":
    "That code is not right. Check the latest email and try again.",
  "auth.failure.expiredCode":
    "That code has expired. Request a new code and use the latest email.",
  "auth.failure.notConfirmed":
    "Confirm your email first: enter the code we sent, or request a new code.",
  "auth.failure.notAuthorized":
    "The email or password is not right. Check both and try again.",
  "auth.failure.rateLimited":
    "Too many attempts. Wait a few minutes, then try again.",
  "auth.failure.network":
    "Could not reach the sign-in service. Check your connection and try again.",
  "auth.failure.error": "Something went wrong. Try again in a moment.",

  // Password rules. The checklist uses auth.rule.*; the one-sentence text uses auth.rules.*.
  "auth.rule.length": {
    one: "At least {count} character",
    other: "At least {count} characters",
  },
  "auth.rule.lowercase": "A lower case letter",
  "auth.rule.uppercase": "An upper case letter",
  "auth.rule.number": "A number",
  "auth.rule.symbol": "A symbol",
  "auth.rule.status.met": "{rule}: Met",
  "auth.rule.status.notMet": "{rule}: Not met yet",
  "auth.rule.announce.met": "{rule} met.",
  "auth.rule.announce.notMet": "{rule} not met.",
  "auth.rule.announce.count": {
    one: "{met} of {count} rule met.",
    other: "{met} of {count} rules met.",
  },
  "auth.rules.clause.lowercase": "a lower case letter",
  "auth.rules.clause.uppercase": "an upper case letter",
  "auth.rules.clause.number": "a number",
  "auth.rules.clause.symbol": "a symbol",
  "auth.rules.withClauses": "{length}, with {rules}.",
  "auth.rules.lengthOnly": "{length}.",
  "auth.rules.listEnd": "{rest} and {last}",

  // Invites: arriving from a link, joining, and sharing one
  "invite.checking": "Checking your Invite...",
  "invite.signedOut.heading": "You were invited to a Home",
  "invite.signedOut.label": "Invite",
  "invite.signedOut.title": "To live in a Home",
  "invite.signedOut.explain": "Chores are shared by each person's energy. You only take on what you accept.",
  "invite.signedOut.next": "To join the Home, create a login or sign in to yours. The Invite is kept.",
  "invite.signedOut.haveLogin": "I already have a login",
  "invite.signedOut.expiry": "Valid until {date}, for one person.",
  "invite.lookup.problem":
    "Homeowner could not check your Invite right now. Your link is kept, so you can still sign in and try again.",
  "invite.dead.not_found":
    "This Invite link is not valid. It may have been copied wrongly. Ask the Resident for a new Invite.",
  "invite.dead.used":
    "This Invite was already used. An Invite works only once, so ask the Resident for a new one.",
  "invite.dead.expired":
    "This Invite has expired. An Invite lasts seven days, so ask the Resident for a new one.",
  "invite.dead.continue": "Continue",
  "invite.join.heading": "Join a Home",
  "invite.join.loading": "Getting your Invite ready...",
  "invite.join.submit": "Join this Home",
  "invite.join.dismiss": "Not now",
  "invite.leave.heading": "Joining means leaving your Home",
  "invite.leave.warning":
    "Joining this Home means leaving your current one. Your Preferences and Restrictions for its Chores are deleted. If you are its last Resident, the Home and its Chores are deleted too.",
  "invite.leave.confirm": "Leave my Home and join this one",
  "invite.leave.cancel": "Stay in my Home",
  "invite.alreadyHere":
    "You already live in this Home, so there was nothing to join. The Invite was not used up.",
  "invite.failure.offline":
    "Homeowner cannot reach the service, so you have not joined. Your Invite is kept; check your connection and try again.",
  "invite.failure.error":
    "Something went wrong and you have not joined. Your Invite is kept; try again in a moment.",
  "invite.failure.notSignedIn":
    "Your sign-in has ended. Sign in again to continue.",
  "invite.failure.retry": "Try again",
  "invite.rating.heading": "Rate the biggest Chores",
  "invite.rating.joined": "You joined {home}.",
  "invite.rating.joinedUnnamed": "You joined the Home.",
  "invite.rating.subtitle": "So the plan starts knowing what wears you out. Each answer saves right away.",
  "invite.rating.preferenceOf": "Your preference for {chore}",
  "invite.rating.loading": "Loading the Chores...",
  "invite.rating.problem":
    "The Chores could not be loaded, so there is nothing to rate right now. You can skip this step.",
  "invite.rating.restricted": "I cannot do this Chore",
  "invite.rating.saved": "Saved.",
  "invite.rating.saveFailed":
    "Your change could not be saved, so it was undone. Check your connection and try again.",
  "invite.rating.done": "Done",
  "invite.rating.skip": "Skip for now",
  "invite.share.heading": "Invite a Resident",
  "invite.share.hint": "A single-use link for someone you live with. It works for seven days.",
  "invite.share.button": "Share an Invite link",
  "invite.share.title": "Join my Home on Homeowner",
  "invite.share.text":
    "Join my Home on Homeowner. This link works once and lasts seven days.",
  "invite.share.shared":
    "Your Invite is ready and was handed to the app you chose.",
  "invite.share.copied":
    "Your Invite link is copied. Paste it into a message to send it.",
  "invite.share.failed":
    "The Invite link could not be shared or copied. Try again.",
  "invite.share.tooMany":
    "Your Home already has the most open Invites allowed. Wait for some to be used or to expire.",
  "invite.share.noHome": "You need a Home before you can invite anyone.",
  "invite.share.offline":
    "Homeowner cannot reach the service, so no Invite was made. Check your connection and try again.",
  "invite.share.error":
    "Something went wrong and no Invite was made. Try again in a moment.",

  // Settings
  "settings.heading": "Settings",
  "settings.appearance.label": "Appearance",
  "settings.appearance.system": "System",
  "settings.appearance.light": "Light",
  "settings.appearance.dark": "Dark",
  "settings.language.label": "Language",
  "settings.appearanceLanguage.label": "Appearance and language",
  "settings.appearance.caption": "System follows your phone.",
  "settings.language.caption": "Changes at once, nothing to save.",

  // Catalog: the questionnaire, the review of suggested Chores, and adding from the Catalog
  "home.create.step": "Step {step} of {total}",
  "home.create.next": "Next: about your Home",
  "home.create.back": "Back",
  "home.create.recovered.chores":
    "You already have a Home, so it was loaded. The Chores you reviewed were not added; add them from the Catalog.",
  "catalog.questions.heading": "About your Home",
  "catalog.questions.submit": "Suggest Chores",
  "catalog.questions.skip": "Skip and add Chores later",
  "catalog.questions.invalid":
    "Some answers need fixing. Check the fields below.",
  "catalog.questions.offline":
    "Homeowner cannot reach the service, so no Chores could be suggested. Your answers are still here; check your connection and try again.",
  "catalog.questions.error":
    "Something went wrong suggesting Chores. Your answers are still here; try again in a moment.",
  "catalog.answers.error.invalid": "This answer is not valid.",
  "catalog.answers.error.out_of_range":
    "This answer is outside the allowed range.",
  "catalog.answers.error.unknown": "This answer is not recognised.",
  "catalog.rooms.legend": "Rooms",
  "catalog.rooms.range": "From 0 to {max}",
  "catalog.rooms.bedrooms": "Bedrooms",
  "catalog.rooms.bathrooms": "Bathrooms",
  "catalog.rooms.kitchens": "Kitchens",
  "catalog.rooms.livingRooms": "Living rooms",
  "catalog.rooms.laundryAreas": "Laundry areas",
  "catalog.outdoor.legend": "Outdoor space",
  "catalog.outdoor.balcony": "Balcony",
  "catalog.outdoor.yard": "Yard",
  "catalog.outdoor.garden": "Garden",
  "catalog.outdoor.add": "Add a {area}",
  "catalog.outdoor.balconies": "Balconies",
  "catalog.outdoor.yards": "Yards",
  "catalog.outdoor.gardens": "Gardens",
  "catalog.pets.legend": "Pets",
  "catalog.pets.dog": "Dog",
  "catalog.pets.cat": "Cat",
  "catalog.pets.fish": "Fish",
  "catalog.pets.bird": "Bird",
  "catalog.pets.other": "Another kind of pet",
  "catalog.collection.legend": "Trash and recycling collection",
  "catalog.collection.trash": "Trash collection days",
  "catalog.collection.recycling": "Recycling collection days",
  "catalog.habits.legend": "Cooking and appliances",
  "catalog.habits.cooking.legend": "How often do you cook at home?",
  "catalog.habits.cooking.rarely": "Rarely",
  "catalog.habits.cooking.sometimes": "Sometimes",
  "catalog.habits.cooking.daily": "Every day",
  "catalog.habits.dishwasher": "We have a dishwasher",
  "catalog.habits.washingMachine": "We have a washing machine",
  "catalog.regenerate.prompt":
    "Changing your answers suggests the Chores again and loses your edits. Continue?",
  "catalog.regenerate.confirm": "Yes, suggest again",
  "catalog.regenerate.cancel": "Keep my edits",
  "catalog.review.heading": "Review your Chores",
  "catalog.review.count": {
    one: "{count} Chore suggested",
    other: "{count} Chores suggested",
  },
  "catalog.review.empty": "No Chores are suggested.",
  "catalog.review.remove.label": "Remove {name}",
  "catalog.review.remove.prompt": "Remove {name} from the suggestions?",
  "catalog.review.remove.confirm": "Yes, remove",
  "catalog.review.remove.cancel": "Keep it",
  "catalog.review.removed": "{name} was removed.",
  "catalog.review.edited": "{name} was updated.",
  "catalog.review.item.invalid": "Fix this Chore before saving.",
  "catalog.review.tooMany":
    "That is more Chores than can be created at once. Remove some and try again.",
  "catalog.review.lists.loading": "Getting ready to edit Chores...",
  "catalog.review.lists.error":
    "Something went wrong loading the lists needed to edit Chores. Try again in a moment.",
  "chores.catalog.heading": "Add from the Catalog",
  "chores.catalog.saved": {
    one: "{count} Chore added.",
    other: "{count} Chores added.",
  },
  "catalog.review.submit": {
    one: "Add {count} Chore",
    other: "Add {count} Chores",
  },
  "catalog.save.partial": {
    one: "{count} Chore was not saved: {names}. The others are already added and will not be created again. Tap Try again.",
    other: "{count} Chores were not saved: {names}. The others are already added and will not be created again. Tap Try again.",
  },
  "catalog.save.offline":
    "No Chore was saved because Homeowner cannot reach the service. Check your connection and try again.",
  "catalog.save.error":
    "Something went wrong and no Chore was saved. Try again in a moment.",
  "catalog.save.refused":
    "No Chore was saved. Fix the ones marked and try again.",
  "catalog.clean_kitchen": "Clean the kitchen",
  "catalog.wash_dishes": "Wash the dishes",
  "catalog.load_dishwasher": "Load and unload the dishwasher",
  "catalog.clean_fridge": "Clean the fridge",
  "catalog.clean_oven": "Clean the oven",
  "catalog.clean_bathroom": "Clean the bathroom",
  "catalog.change_bed_linen": "Change the bed linen",
  "catalog.tidy_living_room": "Tidy the living room",
  "catalog.clean_laundry_area": "Clean the laundry area",
  "catalog.wash_laundry": "Wash the laundry",
  "catalog.fold_laundry": "Fold and put away the laundry",
  "catalog.vacuum_floors": "Vacuum the floors",
  "catalog.mop_floors": "Mop the floors",
  "catalog.put_out_trash": "Put out the trash",
  "catalog.put_out_recycling": "Put out the recycling",
  "catalog.sweep_balcony": "Sweep the balcony",
  "catalog.mow_lawn": "Mow the lawn",
  "catalog.sweep_yard": "Sweep the yard",
  "catalog.weed_garden": "Weed the garden",
  "catalog.water_garden": "Water the garden",
  "catalog.walk_dog": "Walk the dog",
  "catalog.feed_dog": "Feed the dog",
  "catalog.bathe_dog": "Bathe the dog",
  "catalog.clean_litter_box": "Clean the litter box",
  "catalog.feed_cat": "Feed the cat",
  "catalog.feed_fish": "Feed the fish",
  "catalog.clean_fish_tank": "Clean the fish tank",
  "catalog.feed_bird": "Feed the bird",
  "catalog.clean_bird_cage": "Clean the bird cage",
  "catalog.care_for_pet": "Care for the pet",

  // Onboarding: the walk through the Home, profile, install and reminders for a new User
  "onboarding.progress": "Step {step} of {total}",
  "onboarding.name.finish": "Reminders",
  "onboarding.name.baseline": "Baseline",
  "onboarding.name.restrictions": "Restrictions",
  "onboarding.name.preferences": "Preferences",
  "onboarding.name.home": "Your Home",
  "onboarding.skip": "Skip (optional)",
  "onboarding.loading": "Loading your setup...",
  "onboarding.load.offline":
    "Homeowner cannot reach the service, so we cannot tell where you left off. Check your connection and try again.",
  "onboarding.load.error":
    "Something went wrong loading your setup. Try again in a moment.",
  "onboarding.load.notSignedIn":
    "Your sign-in has ended. Sign in again to continue.",
  "onboarding.retry": "Try again",
  "onboarding.next": "Next",
  "onboarding.back": "Back",
  "onboarding.advance.offline":
    "Could not reach the service, so you are still on this step. Check your connection and try again.",
  "onboarding.advance.error":
    "Something went wrong saving your progress, so you are still on this step. Try again.",
  "onboarding.advance.notSignedIn":
    "Your sign-in has ended. Sign in again to carry on.",
  "onboarding.reminders.heading": "Turn on reminders",
  "onboarding.reminders.intro":
    "A nudge on this device when your Check-in is due. The app also asks for it whenever you open it, so reminders are optional.",
  "onboarding.reminders.needsInstall":
    "Open Homeowner from its Home Screen icon to turn on reminders, or skip this step.",
  "onboarding.reminders.unsupported": "This browser cannot show reminders.",
  "onboarding.reminders.continue": "Continue",
  "onboarding.reminders.notNow": "Not now",
  "onboarding.baseline.heading": "Your Baseline",
  "onboarding.baseline.intro":
    "How much Energy you usually have on each day of the week. Your daily Check-in adjusts it, so a rough guess is enough.",
  "onboarding.baseline.incomplete":
    "Enter a number for every day, or 0 for a day with no Chores.",
  "onboarding.restrictions.heading": "Your Restrictions",
  "onboarding.preferences.heading": "Your Preferences",
  "onboarding.home.heading": "Create your Home",

  // Voice
  "voice.mic": "Voice command",
  "voice.listening": "Listening. Say what you want done.",
  "voice.confirm": {
    one: "Confirm {count} action",
    other: "Confirm {count} actions",
  },
  "voice.stop": "Stop listening",
  "voice.example": "“I folded the laundry and washed the dishes, and I will not take out the trash today.”",
  "voice.working": "Working on it...",
  "voice.review": "Is this right? Nothing changes until you confirm.",
  "voice.remove": "Remove: {action}",
  "voice.close": "Close",
  "voice.again": "Say it again",
  "voice.nothing": "I did not catch that. Say it again.",
  "voice.split": "That is too much at once. Split it into smaller commands.",
  "voice.unavailable": "Voice is not available right now.",
  "voice.error": "Something went wrong. Try again.",
  "voice.failed": "Could not understand right now. Nothing was changed.",
  "voice.retry": "Try again",
  "voice.limit": "You have used today's voice commands. They reset tomorrow.",
  "voice.left": "Voice commands left today: {count}",
  "voice.device": "Voice is not available on this device.",
  "voice.permission": "Allow the microphone for this app in your phone or browser settings, then try again.",
  "voice.pickFirst": "Pick one option to confirm.",
  "voice.applying": "Applying...",
  "voice.empty": "Nothing left to apply.",
  "voice.result.ok": "Done",
  "voice.result.failed": "Did not work",
  "voice.action.create": "New Chore: {name}, {schedule}",
  "voice.action.edit": "Change {name}: {changes}",
  "voice.action.accept": "Accept {name}",
  "voice.action.take": "Take {name}",
  "voice.action.refuse": "Refuse {name}",
  "voice.action.complete": "Complete {name}",
  "voice.action.choice": "Which one?",
  "voice.change": "{field} {value}",
  "voice.field.name": "name",
  "voice.field.category": "category",
  "voice.field.baseEffort": "effort",
  "voice.field.importance": "importance",
  "voice.field.intervalDays": "repeat",
  "voice.field.allowedWeekdays": "days",
  "voice.days.any": "any day",

  // Toasts
  "toast.dismiss": "Dismiss message",
  "toast.region": "Messages",
  "undo.action": "Undo",
  "undo.altText": "Undo the action you just took",
} as const satisfies Record<string, Message>;

export type MessageKey = keyof typeof enUS;
