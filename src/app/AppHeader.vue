<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { RouterLink } from 'vue-router'
import { useAppStore } from '@/stores/app'
import AppLogo from './AppLogo.vue'
import BackupButton from './BackupButton.vue'
import { navItems } from './nav'

const { currentServiceYear } = storeToRefs(useAppStore())
</script>

<template>
  <header
    class="flex items-center justify-between gap-4 px-4 pt-[max(1.125rem,env(safe-area-inset-top))] md:flex-wrap md:px-14 md:pt-7"
  >
    <RouterLink
      to="/"
      class="flex min-w-0 items-center gap-2.5 no-underline hover:text-ink md:gap-3.5"
      aria-label="TSA — Territory Servant Assistant, home"
    >
      <AppLogo />
      <!--
        "TSA" then the full name, muted and smaller. On phones the name wraps onto a hidden
        second line when it doesn't fit beside TSA, so only TSA shows.
      -->
      <span
        class="flex min-w-0 flex-wrap items-baseline gap-x-2 leading-7 max-md:h-7 max-md:overflow-hidden"
      >
        <b class="font-display text-[19px] font-bold tracking-[-0.01em] md:text-[22px]">TSA</b>
        <span class="text-[13px] text-muted md:text-sm">Territory Servant Assistant</span>
      </span>
      <span class="mx-1.5 hidden h-6 w-px bg-ring md:block" aria-hidden="true" />
      <span
        class="hidden rounded-full bg-lavender px-3 py-1.5 text-[13px] font-semibold text-lavender-ink md:inline-block"
      >
        SY {{ currentServiceYear }}
      </span>
    </RouterLink>

    <!-- Desktop: nav pills. Phones use the floating tab bar instead. -->
    <nav aria-label="Main" class="hidden flex-wrap items-center gap-2.5 md:flex">
      <RouterLink
        v-for="item in navItems"
        :key="item.to"
        v-slot="{ href, navigate, isActive, isExactActive }"
        :to="item.to"
        custom
      >
        <a
          :href="href"
          class="inline-flex min-h-11 items-center rounded-full px-5 text-[15px] font-medium no-underline transition-colors"
          :class="
            (item.exact ? isExactActive : isActive)
              ? 'bg-ink text-white hover:text-white'
              : 'bg-pill text-ink hover:bg-surface hover:text-ink'
          "
          :aria-current="(item.exact ? isExactActive : isActive) ? 'page' : undefined"
          @click="navigate"
        >
          {{ item.label }}
        </a>
      </RouterLink>
      <BackupButton class="ml-2" />
    </nav>

    <BackupButton class="md:hidden" />
  </header>
</template>
