<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<NcContent appName="totem" class="totem-staff">
		<!--
			The default slot, not `#list`: `#list` wraps its content in one <ul>, so several captioned lists
			inside it would nest <ul> in <ul> (epidemiologia's ADR-0005). Each caption labels its own list
			through aria-labelledby; it is not a heading, so the navigation adds no heading level.
		-->
		<component :is="isPhone ? MenuRow : NcAppNavigation" aria-label="Tótem">
			<NcAppNavigationList
				v-for="(group, index) in GROUPS"
				:key="group"
				:aria-labelledby="`totem-nav-${index}`">
				<NcAppNavigationCaption :name="group" :headingId="`totem-nav-${index}`" />
				<NcAppNavigationItem
					v-for="section in inGroup(group)"
					:key="section.id"
					:name="section.name"
					:href="urlFor(section.id)"
					:active="current === section.id"
					@click="go(section.id, $event)">
					<template #icon>
						<component :is="ICONS[section.id]" :size="20" />
					</template>
					<!-- NcAppNavigationItem does not see a slot that appears later: the slot is always there, its content is not. -->
					<template v-if="section.id === 'box'" #counter>
						<template v-if="waiting">
							<NcCounterBubble :count="waiting" />
							<span class="totem-sr">en espera</span>
						</template>
					</template>
				</NcAppNavigationItem>
			</NcAppNavigationList>

			<template #footer>
				<NcButton
					variant="tertiary"
					wide
					:href="totemUrl"
					target="_blank"
					rel="noopener noreferrer">
					<template #icon>
						<TabletCellphone :size="20" />
					</template>
					Abrir tótem
				</NcButton>
			</template>
		</component>

		<component :is="VIEWS[current]" :key="current" v-bind="viewProps" />
	</NcContent>
</template>

<script>
import { loadState } from '@nextcloud/initial-state'
import { generateUrl } from '@nextcloud/router'
import { useIsSmallMobile } from '@nextcloud/vue/composables/useIsMobile'
import { h, markRaw } from 'vue'
import NcAppNavigation from '@nextcloud/vue/components/NcAppNavigation'
import NcAppNavigationCaption from '@nextcloud/vue/components/NcAppNavigationCaption'
import NcAppNavigationItem from '@nextcloud/vue/components/NcAppNavigationItem'
import NcAppNavigationList from '@nextcloud/vue/components/NcAppNavigationList'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcContent from '@nextcloud/vue/components/NcContent'
import NcCounterBubble from '@nextcloud/vue/components/NcCounterBubble'
import ChartBar from 'vue-material-design-icons/ChartBar.vue'
import Desk from 'vue-material-design-icons/Desk.vue'
import Monitor from 'vue-material-design-icons/Monitor.vue'
import Printer from 'vue-material-design-icons/Printer.vue'
import TabletCellphone from 'vue-material-design-icons/TabletCellphone.vue'
import ViewGridOutline from 'vue-material-design-icons/ViewGridOutline.vue'
import PantallasView from '../admin/PantallasView.vue'
import ServiciosView from '../admin/ServiciosView.vue'
import TotemsView from '../admin/TotemsView.vue'
import BoxView from '../box/BoxView.vue'
import StatsView from '../stats/StatsView.vue'
import { box } from '../api.js'
import { poll } from '../lib/poll.js'
import { navigate, onBack, sectionFrom, urlFor } from './location.js'
import { GROUPS, SECTIONS } from './sections.js'

const ICONS = {
	box: markRaw(Desk),
	estadisticas: markRaw(ChartBar),
	servicios: markRaw(ViewGridOutline),
	pantallas: markRaw(Monitor),
	totems: markRaw(Printer),
}
const VIEWS = {
	box: markRaw(BoxView),
	estadisticas: markRaw(StatsView),
	servicios: markRaw(ServiciosView),
	pantallas: markRaw(PantallasView),
	totems: markRaw(TotemsView),
}

/** On a phone, where Nextcloud hides its menu behind a button, the same entries are a row above the section. */
const MenuRow = (attrs, { slots }) => h('nav', { ...attrs, class: 'totem-menu' }, [slots.default(), slots.footer()])

/** The menu's number needs the queues in every section, so the staff app asks: 6 requests a minute per open page. */
const OVERVIEW_EVERY = 10000

/**
 * The section the page was opened at: the one the server's route said, refined by the # when that is
 * the configuration (/admin#pantallas). If the server said nothing, the address does.
 */
function initialSection() {
	let told = null
	try {
		told = loadState('totem', 'section')
	} catch {
		// No initial state: read the address instead.
	}
	if (!SECTIONS.some((s) => s.id === told)) {
		return sectionFrom(window.location)
	}
	const refined = sectionFrom(window.location, told)
	const inConfiguration = SECTIONS.find((s) => s.id === refined)?.group === 'Configuración'
	return told === 'servicios' && inConfiguration ? refined : told
}

export default {
	name: 'StaffApp',
	components: { NcAppNavigationCaption, NcAppNavigationItem, NcAppNavigationList, NcButton, NcContent, NcCounterBubble, TabletCellphone },
	setup: () => ({ MenuRow: markRaw(MenuRow), NcAppNavigation: markRaw(NcAppNavigation), isPhone: useIsSmallMobile() }),
	data() {
		return { GROUPS, ICONS, VIEWS, current: initialSection(), overview: null, offline: false }
	},

	computed: {
		totemUrl() {
			return generateUrl('/apps/totem/totem')
		},

		/** The turnos waiting in all the unidades. */
		waiting() {
			return (this.overview?.servicios ?? []).reduce((sum, servicio) => sum + servicio.waiting, 0)
		},

		/** Atender alone shows the overview. */
		viewProps() {
			return this.current === 'box' ? { overview: this.overview, offline: this.offline, onRefresh: this.readOverview } : {}
		},
	},

	watch: {
		/**
		 * Atender opens on what the server says at that moment: a ventanilla just created is already in the choice.
		 *
		 * @param section
		 */
		current(section) {
			if (section === 'box') {
				this.readOverview()
			}
			this.$nextTick(this.showEntry)
		},
	},

	mounted() {
		this.stopListening = onBack((section) => {
			this.current = section
		})
		this.readOverview()
		this.showEntry()
	},

	beforeUnmount() {
		this.stopListening?.()
		this.poller?.stop()
	},

	methods: {
		inGroup(group) {
			return SECTIONS.filter((s) => s.group === group)
		},

		urlFor,

		/** Scrolls the row of a phone to the entry of the section showing. */
		showEntry() {
			this.$el.querySelector('.totem-menu [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
		},

		/** Ask for the overview at once and then on the timer, dropping an answer already on its way. */
		readOverview() {
			this.poller?.stop()
			this.poller = poll({
				load: box.boxes,
				onData: (overview) => {
					this.overview = overview
					this.offline = false
				},
				onOffline: () => { this.offline = true },
				every: OVERVIEW_EVERY,
			})
		},

		/**
		 * A plain click switches section here; a click with a modifier key is the browser's (a new tab).
		 *
		 * @param section
		 * @param event
		 */
		go(section, event) {
			if (event && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0)) {
				return
			}
			event?.preventDefault()
			this.current = section
			navigate(section)
		},
	},
}
</script>
