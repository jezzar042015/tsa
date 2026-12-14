<script setup lang="ts">
import { RouterLink } from 'vue-router'
import NavIcon from './NavIcon.vue'
import { navItems } from './nav'

const tabs = navItems.filter((item) => item.mobile)
</script>

<template>
  <!-- Floating pill bar: 16px from the sides, 24px from the bottom (or the safe area). -->
  <nav
    aria-label="Main"
    class="fixed inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-40 rounded-full bg-pill p-1.5 shadow-float md:hidden"
  >
    <ul class="flex gap-1">
      <RouterLink
        v-for="item in tabs"
        :key="item.to"
        v-slot="{ href, navigate, isActive, isExactActive }"
        :to="item.to"
        custom
      >
        <li :class="(item.exact ? isExactActive : isActive) ? 'flex-[1.6]' : 'flex-1'">
          <a
            :href="href"
            class="flex min-h-12 items-center justify-center gap-2 rounded-full no-underline transition-colors"
            :class="
              (item.exact ? isExactActive : isActive)
                ? 'bg-ink px-3 text-sm font-semibold text-white hover:text-white'
                : 'text-ink hover:bg-surface hover:text-ink'
            "
            :aria-label="(item.exact ? isExactActive : isActive) ? undefined : item.label"
            :aria-current="(item.exact ? isExactActive : isActive) ? 'page' : undefined"
            @click="navigate"
          >
            <NavIcon :path="item.icon" />
            <span v-if="item.exact ? isExactActive : isActive" class="truncate">
              {{ item.label }}
            </span>
          </a>
        </li>
      </RouterLink>
    </ul>
  </nav>
</template>
